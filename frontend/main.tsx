import React from 'react';
import { createRoot } from 'react-dom/client';
import 'maplibre-gl/dist/maplibre-gl.css';
import './styles.css';
import App from './shell/App';

createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
