import { createRoot } from 'react-dom/client';
import '../../../web/src/index.css';
import Workspace from '../../../web/src/workspace/Workspace';

createRoot(document.getElementById('root')!).render(
  <Workspace onNavigateHome={() => window.location.reload()} />,
);
