import React from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  useLocation,
  Navigate,
} from "react-router-dom";

import Navbar from "./components/Navbar.jsx";
import Footer from "./components/Footer.jsx";

import Home from "./pages/home.jsx";
import Doctors from "./pages/doctors.jsx";
import Appointment from "./pages/appointment.jsx";
import Login from "./pages/login.jsx";
import Signup from "./pages/signup.jsx";
import Profile from "./pages/profile.jsx";
import MyAppointments from "./pages/myAppointments.jsx";
import StaffDashboard from "./pages/staffDashboard.jsx";
import StaffApply from "./pages/staffApply.jsx";
import AdminDashboard, { AdminDashboardIndex } from "./pages/adminDashboard.jsx";
import AdminApplications from "./pages/adminApplications.jsx";
import AdminDoctors from "./pages/adminDoctors.jsx";

function AppRoutes() {
  const { pathname } = useLocation();
  const hidePublicNavbar = [
    "/",
    "/login",
    "/signup",
    "/admin-login",
    "/staff/apply",
    "/staff-dashboard",
  ].includes(pathname);
  const isAdminPortal = pathname.startsWith("/admin-dashboard");

  // Navbar and Footer show on the same pages
  const showPublicLayout = !hidePublicNavbar && !isAdminPortal;

  return (
    <div className={`app-shell${showPublicLayout ? " public-layout" : ""}`}>
      {showPublicLayout && <Navbar />}
      <div className="app-content">
        <Routes>
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="/home" element={<Home />} />
          <Route path="/doctors" element={<Doctors />} />
          <Route path="/appointment" element={<Appointment />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/my-appointments" element={<MyAppointments />} />
          <Route path="/staff-dashboard" element={<StaffDashboard />} />
          <Route path="/staff/apply" element={<StaffApply />} />
          <Route path="/admin-dashboard" element={<AdminDashboard />}>
            <Route index element={<AdminDashboardIndex />} />
            <Route path="applications" element={<AdminApplications />} />
            <Route path="doctors" element={<AdminDoctors />} />
          </Route>
          <Route path="/login" element={<Login />} />
          <Route path="/admin-login" element={<Login adminOnly />} />
          <Route path="/signup" element={<Signup />} />
        </Routes>
      </div>
      {showPublicLayout && <Footer />}
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}

export default App;