/* ============================================================
   REALITY POSTER STUDIO — photo panel · the riso voice
   Newsprint / Dot + line / Cut's Colour row and dials are the shared
   press panel (../../../studio-shared/press-panels.jsx VoicePanel), the
   one copy Print Studio shows too; this is Poster's call of it.
   ============================================================ */
import { VoicePanel } from '../../../studio-shared/press-panels.jsx';

function VoiceControls({ el, update, t, plates }){
  return <VoicePanel el={el} update={update} t={t} plates={plates}
    note="Prints on cream on either theme, in the locked inks, with no added wear — the Finish tab's grain, dust and misprint don't apply here." />;
}

export { VoiceControls };
