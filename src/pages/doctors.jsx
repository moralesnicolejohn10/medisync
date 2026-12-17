import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { apiRequest } from "../lib/api";
import "./doctors.css";

const DOCTORS_PER_PAGE = 12;

function Doctors() {
  const [searchParams] = useSearchParams();
  const specialty = searchParams.get("specialty")?.trim().toLowerCase();
  const [doctors, setDoctors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [selectedDoctor, setSelectedDoctor] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    async function loadDoctors() {
      try {
        const data = await apiRequest("/doctors");
        setDoctors(data || []);
      } catch {
        setErrorMessage("Could not load doctors. Please try again later.");
      } finally {
        setLoading(false);
      }
    }

    loadDoctors();
  }, []);

  const filteredDoctors = specialty
    ? doctors.filter((doctor) =>
        `${doctor.specialization} ${doctor.full_name}`.toLowerCase().includes(specialty)
      )
    : doctors;
  const pageCount = Math.ceil(filteredDoctors.length / DOCTORS_PER_PAGE);
  const visibleDoctors = filteredDoctors.slice(
    (currentPage - 1) * DOCTORS_PER_PAGE,
    currentPage * DOCTORS_PER_PAGE
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [specialty]);

  useEffect(() => {
    setCurrentPage((page) => Math.min(page, Math.max(pageCount, 1)));
  }, [pageCount]);

  return (
    <main className="doctors-page">
      <header className="doctors-header">
        <h1>{specialty ? `Doctors for ${searchParams.get("specialty")}` : "Our Doctors"}</h1>
        <p>Explore doctors and choose an available time for your appointment.</p>
        {specialty && <Link to="/doctors">Clear specialty filter</Link>}
      </header>

      {errorMessage && <p className="doctors-feedback error" role="alert">{errorMessage}</p>}
      {loading ? (
        <p role="status">Loading doctors...</p>
      ) : filteredDoctors.length === 0 ? (
        <p className="doctors-empty" role="status">
          {doctors.length === 0 ? "No doctor profiles are available yet." : "No doctors match this specialty."}
        </p>
      ) : (
        <div className="doctor-grid">
          {visibleDoctors.map((doctor) => (
            <article className="doctor-card" key={doctor.id}>
              <img
                className="doctor-avatar"
                src="/medisync-mark.jpg"
                alt="MediSync doctor profile"
              />
              <h2>{doctor.full_name}</h2>
              <p>{doctor.specialization}</p>
              <div className="doctor-card-contact">
                <span>Staff contact</span>
                {doctor.contact_number ? (
                  <a href={`tel:${doctor.contact_number.replace(/[^\d+]/g, "")}`}>
                    {doctor.contact_number}
                  </a>
                ) : (
                  <span className="doctor-contact-missing">Not provided</span>
                )}
              </div>
              <button
                type="button"
                className="doctor-details-link"
                onClick={() => setSelectedDoctor(doctor)}
              >
                View details
              </button>
            </article>
          ))}
        </div>
      )}
      {!loading && pageCount > 1 && (
        <nav className="doctor-pagination" aria-label="Doctor pages">
          <button
            type="button"
            onClick={() => {
              setCurrentPage((page) => page - 1);
              setSelectedDoctor(null);
            }}
            disabled={currentPage === 1}
          >
            Previous
          </button>
          <span aria-live="polite">
            Page {currentPage} of {pageCount}
          </span>
          <button
            type="button"
            onClick={() => {
              setCurrentPage((page) => page + 1);
              setSelectedDoctor(null);
            }}
            disabled={currentPage === pageCount}
          >
            Next
          </button>
        </nav>
      )}
      {selectedDoctor && (
        <div
          className="doctor-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedDoctor(null);
          }}
        >
          <section
            className="doctor-details-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="doctor-details-title"
          >
            <button
              type="button"
              className="doctor-modal-close"
              aria-label="Close doctor details"
              onClick={() => setSelectedDoctor(null)}
            >
              ×
            </button>
            <img
              className="doctor-modal-avatar"
              src="/medisync-mark.jpg"
              alt="MediSync doctor profile"
            />
            <p className="doctor-modal-eyebrow">Doctor information</p>
            <h2 id="doctor-details-title">{selectedDoctor.full_name}</h2>
            <p className="doctor-modal-specialization">{selectedDoctor.specialization}</p>
            <dl className="doctor-detail-list">
              <div>
                <dt>Staff contact number</dt>
                <dd>
                  {selectedDoctor.contact_number ? (
                    <a href={`tel:${selectedDoctor.contact_number.replace(/[^\d+]/g, "")}`}>
                      {selectedDoctor.contact_number}
                    </a>
                  ) : "Not provided"}
                </dd>
              </div>
              <div>
                <dt>Room location</dt>
                <dd>{selectedDoctor.room_location || "Not provided"}</dd>
              </div>
            </dl>
            <Link
              to={`/appointment?doctor=${selectedDoctor.id}`}
              className="doctor-book-link"
              onClick={() => setSelectedDoctor(null)}
            >
              View available times
            </Link>
          </section>
        </div>
      )}
    </main>
  );
}

export default Doctors;
