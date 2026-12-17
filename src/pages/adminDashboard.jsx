import React, { useEffect, useState } from "react";
import { NavLink, Navigate, Outlet, useNavigate } from "react-router-dom";
import { apiRequest } from "../lib/api";
import "./adminDashboard.css";

function AdminDashboard() {
  const navigate = useNavigate();
  const [access, setAccess] = useState("checking");
  const [accessError, setAccessError] = useState("");
  const [logoutError, setLogoutError] = useState("");

  useEffect(() => {
    let active = true;

    async function verifyAdmin() {
      try {
        const { user, access } = await apiRequest("/auth/session");
        if (!user) {
          navigate("/login", { replace: true });
          return;
        }

        if (!active) return;
        if (access.role !== "admin") {
          navigate(access.role === "staff" ? "/staff-dashboard" : "/profile", { replace: true });
          return;
        }
        setAccess("allowed");
      } catch (error) {
        if (!active) return;
        setAccessError(
          error instanceof Error
            ? error.message
            : "We could not verify your account. Please sign in again."
        );
        setAccess("error");
      }
    }

    verifyAdmin();
    return () => {
      active = false;
    };
  }, [navigate]);

  async function handleLogout() {
    setLogoutError("");
    try {
      await apiRequest("/auth/logout", { method: "POST" });
      navigate("/login", { replace: true });
    } catch (error) {
      setLogoutError(`Could not log out: ${error.message}`);
      return;
    }
  }

  if (access === "checking") {
    return <main className="admin-loading" role="status">Verifying Admin access...</main>;
  }

  if (access === "error") {
    return <main className="admin-loading"><p role="alert">{accessError}</p></main>;
  }

  return (
    <div className="admin-dashboard-layout">
      <aside className="admin-sidebar" aria-label="Admin portal navigation">
        <div className="admin-brand">
          <img src="/medisync-mark.jpg" alt="" />
          <div><strong>MediSync</strong><span>Admin Portal</span></div>
        </div>
        <nav className="admin-nav">
          <NavLink to="/admin-dashboard/doctors">Doctor records</NavLink>
          <NavLink to="/admin-dashboard/applications">Staff applications</NavLink>
        </nav>
        <button type="button" className="admin-logout" onClick={handleLogout}>Log out</button>
      </aside>

      <main className="admin-dashboard">
        {logoutError && <p className="admin-feedback error" role="alert">{logoutError}</p>}
        <Outlet />
      </main>
    </div>
  );
}

export function AdminDashboardIndex() {
  return <Navigate to="/admin-dashboard/applications" replace />;
}

export default AdminDashboard;
