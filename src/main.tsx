import {createRoot} from 'react-dom/client';
import {ToastContainer} from 'react-toastify';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <ToastContainer
      position="top-right"
      autoClose={4000}
      newestOnTop
      closeOnClick
      pauseOnHover
      limit={4}
    />
  </>
);
