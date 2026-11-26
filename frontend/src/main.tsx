import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './hooks/useAuth';
import { ToastProvider } from './components/ui';
import './theme.css';
import './styles.css';
import './complaints.css';
import './analysis.css';
import './work.css';
import './admin.css';
import './connected.css';
import './community.css';
import './motion.css';
import './editorial.css';
import './notifications.css';

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><BrowserRouter><ToastProvider><AuthProvider><App /></AuthProvider></ToastProvider></BrowserRouter></React.StrictMode>);
