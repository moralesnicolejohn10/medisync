import React, { useEffect, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { apiRequest } from "../lib/api";
import "./Navbar.css";

function Navbar() {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState("");

  const closeMenu = () => {
    setMenuOpen(false);
  };

  useEffect(() => {
    let active = true;
    apiRequest("/auth/session").then(({ user }) => {
      if (!active) return;
      setSession(user);
      setAuthReady(true);
    }).catch(() => {
      if (!active) return;
      setAuthError("Could not check your login status. Refresh the page and try again.");
      setAuthReady(true);
    });

    return () => {
      active = false;
    };
  }, []);

  async function handleLogout() {
    setAuthError("");
    try {
      await apiRequest("/auth/logout", { method: "POST" });
    } catch (error) {
      setAuthError(`Could not log out: ${error.message}`);
      return;
    }
    setSession(null);
    closeMenu();
    navigate("/login", { replace: true });
  }

  return (
    <nav className="navbar">
      <div className="navbar-container">

        <Link to="/home" className="navbar-logo" onClick={closeMenu}>
          <img src="/medisync-logo.jpg" alt="MediSync Home" />
        </Link>

        <button
          className="hamburger"
          onClick={() => setMenuOpen(!menuOpen)}
          aria-label="Toggle navigation menu"
          aria-expanded={menuOpen}
        >
          {menuOpen ? "✕" : "☰"}
        </button>

        <div className={`nav-links ${menuOpen ? "active" : ""}`}>
          <NavLink to="/home" onClick={closeMenu}>Home</NavLink>
          <NavLink to="/appointment" onClick={closeMenu}>Appointment</NavLink>
          <NavLink to="/doctors" onClick={closeMenu}>Doctors</NavLink>
          {authReady && (session ? (
            <>
              <NavLink to="/profile" onClick={closeMenu}>Profile</NavLink>
              <NavLink to="/my-appointments" onClick={closeMenu}>My Appointment</NavLink>
              <button type="button" className="nav-auth-link" onClick={handleLogout}>
                Log Out
              </button>
            </>
          ) : (
            <NavLink to="/login" onClick={closeMenu}>Log In</NavLink>
          ))}
        </div>
      </div>
      {authError && <p className="navbar-feedback" role="alert">{authError}</p>}
    </nav>
  );
}

export default Navbar;