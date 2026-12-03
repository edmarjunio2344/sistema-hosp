import React from 'react';
import ReactDOM from 'react-dom/client';
import { ExtensionApp } from '../components/ExtensionApp';
import '../index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ExtensionApp mode="sidepanel" />
  </React.StrictMode>,
);
