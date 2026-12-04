import React, { useEffect } from 'react';
import { Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import Header from '../components/common/Header';
import Footer from '../components/common/Footer';
import Home from '../pages/Home';
import About from '../pages/About';
import Events from '../pages/Events';
import Newsletter from '../pages/Newsletter';
import Resources from '../pages/Resources';
import Sponsors from '../pages/Sponsors';
import Places from '../pages/Places';
import DenverMT from '../pages/DenverMT';
import MtDashboard from '../pages/MtDashboard';
import MtRides from '../pages/MtRides';
import Trading from '../pages/Trading';
import Admin from '../pages/Admin';
import AdminAbout from '../pages/AdminAbout';
import ResetPassword from '../pages/ResetPassword';
import { useAuth } from '../context/AuthContext';

const AuthRedirector = () => {
  const { redirectPath, clearRedirectPath } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!redirectPath) return;
    clearRedirectPath();
    if (location.pathname === redirectPath) return;
    navigate(redirectPath, { replace: true });
  }, [redirectPath, clearRedirectPath, navigate, location.pathname]);

  return null;
};

const AppRoutes = () => {
  return (
    <div className="app">
      <Header />
      <main>
        <AuthRedirector />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/home" element={<Home />} />
          <Route path="/about" element={<About />} />
          <Route path="/events" element={<Events />} />
          <Route path="/resources" element={<Resources />} />
          <Route path="/newsletter" element={<Newsletter />} />
          <Route path="/sponsors" element={<Sponsors />} />
          <Route path="/places" element={<Places />} />
          <Route path="/denver-mt" element={<DenverMT />} />
          <Route path="/denver-mt/dashboard" element={<MtDashboard />} />
          <Route path="/denver-mt/rides" element={<MtRides />} />
          <Route path="/trading" element={<Trading />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/admin/about" element={<AdminAbout />} />
          <Route path="/reset-password" element={<ResetPassword />} />
        </Routes>
      </main>
      <Footer />
    </div>
  );
};

export default AppRoutes; 
