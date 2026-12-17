
import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

function Home() {
  const navigate = useNavigate();
  const [specialty, setSpecialty] = useState("");
  const [message, setMessage] = useState("");

  const handleSearch = (event) => {
    event.preventDefault();
    const query = specialty.trim();

    if (!query) {
      setMessage("Enter a medical specialty or choose one below.");
      return;
    }

    navigate(`/doctors?specialty=${encodeURIComponent(query)}`);
  };

  const selectSpecialty = (value) => {
    setSpecialty(value);
    setMessage(`${value} selected. Search to view available doctors.`);
  };

  return (
    <main className="home-container">
      <section className="home-content" aria-labelledby="home-title">
        <p className="home-eyebrow">Patient care, made simple</p>
        <h1 id="home-title">Find the right care and book with confidence</h1>
        <p className="home-intro">
          Search by medical specialty, choose a doctor, and schedule your
          hospital appointment.
        </p>

        <form className="specialty-search" onSubmit={handleSearch}>
          <label htmlFor="specialty-search">Medical specialty</label>
          <div className="search-controls">
            <input
              id="specialty-search"
              type="search"
              value={specialty}
              onChange={(event) => {
                setSpecialty(event.target.value);
                if (message) setMessage("");
              }}
              placeholder="Example: Cardiology"
              autoComplete="off"
            />
            <button type="submit">Find a doctor</button>
          </div>
          <p className="search-status" role="status" aria-live="polite">
            {message}
          </p>
        </form>

        <div className="popular-specialties" aria-label="Popular medical specialties">
          <span>Popular:</span>
          {["General Medicine", "Pediatrics", "Cardiology"].map((item) => (
            <button
              type="button"
              className="specialty-chip"
              key={item}
              onClick={() => selectSpecialty(item)}
            >
              {item}
            </button>
          ))}
        </div>

        <div className="home-actions" aria-label="Primary actions">
          <Link className="primary-action" to="/appointment">
            Book an appointment
          </Link>
          <Link className="secondary-action" to="/doctors">
            View all doctors
          </Link>
        </div>
      </section>

    </main>
  );
}

export default Home;
