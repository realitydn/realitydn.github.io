/* ============================================================
   REALITY POSTER STUDIO — useToast
   ============================================================ */
import { Photos } from '../photos.js';

/* Once per load, when the browser stops answering about photos (blobs.js). */
const PHOTOS_STUCK = 'This browser has stopped saving or opening photos. Your posters are still being saved. Close any other Studio tabs. If that doesn’t help, restart the browser.';
function usePhotoNotice(say){
  const told = React.useRef(false);
  React.useEffect(()=>Photos.onHealth(w=>{
    if(w!=='stalled' || told.current) return;
    told.current = true; say(PHOTOS_STUCK, 20000);
  }), [say]);
}

function useToast(){
  /* A short note at the foot of the stage — for things worth saying that
     don't deserve a dialog (Delete on an output format hid rather than
     deleted; a dropped file wasn't a picture). */
  const [toast, setToast] = React.useState(null);
  const toastTimer = React.useRef(null);
  const say = React.useCallback((msg, ms)=>{
    clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = setTimeout(()=>setToast(null), ms||3200);
  }, []);

  usePhotoNotice(say);
  return { toast, setToast, say };
}

export { useToast };
