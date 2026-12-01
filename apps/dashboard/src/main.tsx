import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import './index.css';
import App from './App';
import BillingDocsPreview from './pages/BillingDocsPreview';
import LoginPage from './pages/Login';

const BillingPreviewPage = lazy(() => import('./pages/BillingPreview'));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/dev/billing-docs" element={<BillingDocsPreview />} />
        <Route
          path="/preview/billing"
          element={
            <Suspense fallback={null}>
              <BillingPreviewPage />
            </Suspense>
          }
        />
        <Route path="/*" element={<App />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
