/** Constant boot script. Missing, removed, and unknown values follow the system. */
export const THEME_BOOT =
  '(function(){try{var key="cg-theme";var mode=localStorage.getItem(key);var content=mode==="dark"?"dark":mode==="light"?"light":"light dark";var meta=document.querySelector(\'meta[name="color-scheme"]\');if(meta)meta.setAttribute("content",content);}catch(e){}})();';
