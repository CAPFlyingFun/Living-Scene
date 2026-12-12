/* Living Scene · viewport.js
   Keeps --app-h equal to the REAL screen height (same fix as TOTL and PocketForge).

   iOS bug (WebKit 301994): an app opened from the Home Screen with a see-through
   status bar can lay its page out a status bar SHORT of the screen (about 59 px on an
   iPhone 15 Plus). Then 100vh / 100dvh stop early and a dark strip shows at the bottom.

   Fix:
     • for an installed app that's laid out only a status bar or so short, use the
       screen's own height (allowing for Safari's page zoom, which the app inherits)
     • set it as --app-h on <html>; html + body are sized from it (css/app.css)
     • measure again on open, resize, turn, coming back, and 0.1 / 0.25 / 0.6 / 1.2 s
       later, because an iPhone reports the new size a little late
     • "heal": while still short, briefly take the page away and put it back so
       WebKit lays it out afresh (at most every 3 s, never while typing) */
"use strict";
(function(){
  var root=document.documentElement;
  var SHORT_MOST=120;                         // most an iPhone is believed to fall short by
  var ZOOMS=[0.5,0.75,0.85,1,1.15,1.25,1.5,1.75,2,2.5,3];

  function homeScreenApp(){
    if(navigator.standalone===true) return true;
    try{ return matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: fullscreen)").matches; }catch(e){ return false; }
  }
  // the page zoom and the screen's size across/down as held, or null if the window isn't the whole screen
  function zoomedScreen(){
    var long=Math.max(screen.width,screen.height), short=Math.min(screen.width,screen.height);
    var w=window.innerWidth, h=window.innerHeight;
    if(!(w>0 && h>0 && long>0)) return null;
    var upright=h>=w, across=upright?short:long, down=upright?long:short;
    var raw=across/w, zoom=null;
    for(var i=0;i<ZOOMS.length;i++) if(Math.abs(raw-ZOOMS[i])<=ZOOMS[i]*0.015){ zoom=ZOOMS[i]; break; }
    if(zoom===null) return null;
    if(h*zoom>down+2) return null;
    return {zoom:zoom,across:across,down:down};
  }
  function fullScreenHeight(){
    if(!homeScreenApp()) return null;
    var z=zoomedScreen(); if(!z) return null;
    var doc=root.clientHeight||0;
    var laid=doc>0?Math.min(window.innerHeight,doc):window.innerHeight;
    var short=z.down-laid*z.zoom;
    return (short>=-2 && short<=SHORT_MOST) ? Math.ceil(z.down/z.zoom) : null;
  }
  function measureAppHeight(){ var f=fullScreenHeight(); return Math.round(f!=null?f:window.innerHeight); }

  var healedAt=-Infinity;
  function typing(){
    var a=document.activeElement; if(!a) return false;
    if(a.isContentEditable || a.tagName==="TEXTAREA") return true;
    return a.tagName==="INPUT" && !/^(checkbox|radio|range|button|submit|color|file)$/i.test(a.type);
  }
  function heal(){
    if(!document.body || !homeScreenApp() || typing()) return;
    var z=zoomedScreen(); if(!z) return;
    var gap=z.down-window.innerHeight*z.zoom;
    if(gap<20 || gap>SHORT_MOST) return;
    var now=performance.now(); if(now-healedAt<3000) return; healedAt=now;
    var scrolled=[]; document.body.querySelectorAll("*").forEach(function(el){ if(el.scrollTop||el.scrollLeft) scrolled.push([el,el.scrollTop,el.scrollLeft]); });
    var body=document.body, was=body.style.display;
    body.style.display="none"; void body.offsetHeight; body.style.display=was; void body.offsetHeight;
    scrolled.forEach(function(s){ s[0].scrollTop=s[1]; s[0].scrollLeft=s[2]; });
  }
  function unshift(){ if(!typing() && (window.scrollX||window.scrollY)) window.scrollTo(0,0); }
  function apply(){
    heal(); unshift();
    root.style.setProperty("--app-h",measureAppHeight()+"px");
    window.dispatchEvent(new Event("rs-viewport"));
  }
  var later=[];
  function applySoon(){
    apply();
    later.forEach(clearTimeout);
    later=[100,250,600,1200].map(function(ms){ return setTimeout(apply,ms); });
  }
  applySoon();
  addEventListener("resize",applySoon);
  addEventListener("orientationchange",applySoon);
  addEventListener("pageshow",applySoon);
  addEventListener("focus",applySoon);
  addEventListener("load",applySoon);
  document.addEventListener("visibilitychange",function(){ if(!document.hidden) applySoon(); });
  if(window.visualViewport) window.visualViewport.addEventListener("resize",applySoon);
  addEventListener("scroll",function(){ if(window.scrollX||window.scrollY) requestAnimationFrame(unshift); },{passive:true});
})();
