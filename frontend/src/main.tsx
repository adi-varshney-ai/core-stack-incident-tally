import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import DashboardErrorBoundary from './components/DashboardErrorBoundary';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <DashboardErrorBoundary>
      <App />
    </DashboardErrorBoundary>
  </React.StrictMode>,
);
