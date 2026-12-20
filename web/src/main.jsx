import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './cinematic.css';
import './light-theme.css';

const container = document.getElementById('root');
const root = createRoot(container);
root.render(<App />);
