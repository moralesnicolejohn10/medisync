import React from "react";
import { Link } from "react-router-dom";

function Home() {
  return (
    <div>
      <nav className="nav-links">
        <div className="box">
          <img src="/logo.jpg" alt="Hospital Logo" />

          <Link to="/">Home</Link>
          <Link to="/appointment">Appointment</Link>
          <Link to="/doctors">Doctors</Link>
          <Link to="/profile">Profile</Link>
          <Link to="/login">Log In</Link>
        </div>
      </nav>

      <main className="home-container">
        <div className="home-image">
          <img src="/doctors.jpg" alt="Hospital Doctors" />
        </div>

        <div className="search">
          <h1>Hospital Appointment Scheduling System</h1>

          <p>
            Find a doctor and schedule your hospital appointment.
          </p>

          <input
            type="text"
            placeholder="Search a medical specialty"
          />

          <button>Search</button>
        </div>
      </main>
    </div>
  );
}

export default Home;