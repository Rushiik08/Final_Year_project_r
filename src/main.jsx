import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import OperationsPlatform from './components/OperationsPlatform.jsx';
import './index.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <OperationsPlatform />
  </StrictMode>,
);
