import React, { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../lib/api";

const DOCTORS_PER_PAGE = 10;

function AdminDoctors() {
  const [doctorList, setDoctorList] = useState([]);
  const [doctorName, setDoctorName] = useState("");
  const [doctorSpecialization, setDoctorSpecialization] = useState("");
  const [savingDoctor, setSavingDoctor] = useState(false);
  const [editingDoctorId, setEditingDoctorId] = useState("");
  const [editingDoctorName, setEditingDoctorName] = useState("");
  const [editingDoctorSpecialization, setEditingDoctorSpecialization] = useState("");
  const [savingDoctorEdit, setSavingDoctorEdit] = useState(false);
  const [deletingDoctorId, setDeletingDoctorId] = useState("");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const pageCount = Math.ceil(doctorList.length / DOCTORS_PER_PAGE);
  const visibleDoctors = doctorList.slice(
    (currentPage - 1) * DOCTORS_PER_PAGE,
    currentPage * DOCTORS_PER_PAGE
  );

  const loadDoctors = useCallback(async () => {
    setLoading(true);
    setErrorMessage("");
    try {
      const data = await apiRequest("/admin/doctors");
      setDoctorList(data || []);
    } catch (error) {
      setErrorMessage(`Could not load doctor records: ${error.message}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDoctors();
  }, [loadDoctors]);

  useEffect(() => {
    setCurrentPage((page) => Math.min(page, Math.max(pageCount, 1)));
  }, [pageCount]);

  async function handleAddDoctor(event) {
    event.preventDefault();
    setMessage("");
    setErrorMessage("");

    const cleanName = doctorName.trim();
    const cleanSpecialization = doctorSpecialization.trim();
    if (
      !cleanName ||
      cleanName.length > 120 ||
      !cleanSpecialization ||
      cleanSpecialization.length > 120
    ) {
      setErrorMessage("Enter a doctor name (up to 120 characters) and specialization.");
      return;
    }

    setSavingDoctor(true);
    try {
      await apiRequest("/admin/doctors", {
        method: "POST",
        body: {
          full_name: cleanName,
          specialization: cleanSpecialization,
        },
      });
      setDoctorName("");
      setDoctorSpecialization("");
      setMessage("Doctor added. The record is now available for staff applications and patient booking.");
      await loadDoctors();
    } catch (error) {
      setErrorMessage(`Doctor record could not be saved: ${error.message}`);
    } finally {
      setSavingDoctor(false);
    }
  }

  function startEditingDoctor(doctor) {
    setEditingDoctorId(doctor.id);
    setEditingDoctorName(doctor.full_name);
    setEditingDoctorSpecialization(doctor.specialization);
    setMessage("");
    setErrorMessage("");
  }

  async function saveDoctorEdit(event, doctorId) {
    event.preventDefault();
    setMessage("");
    setErrorMessage("");
    const cleanName = editingDoctorName.trim();
    const cleanSpecialization = editingDoctorSpecialization.trim();

    if (
      !cleanName ||
      cleanName.length > 120 ||
      !cleanSpecialization ||
      cleanSpecialization.length > 120
    ) {
      setErrorMessage("Enter a doctor name and specialization, each up to 120 characters.");
      return;
    }

    setSavingDoctorEdit(true);
    try {
      await apiRequest(`/admin/doctors/${doctorId}`, {
        method: "PATCH",
        body: {
          full_name: cleanName,
          specialization: cleanSpecialization,
        },
      });
      setEditingDoctorId("");
      setMessage("Doctor record updated.");
      await loadDoctors();
    } catch (error) {
      const needsPermissionMigration =
        error.message.toLowerCase().includes("permission denied");
      setErrorMessage(
        needsPermissionMigration
          ? "Doctor record could not be updated because database permissions are missing. Run migration 009 in Supabase."
          : `Doctor record could not be updated: ${error.message}`
      );
    } finally {
      setSavingDoctorEdit(false);
    }
  }

  async function deleteDoctor(doctor) {
    const confirmed = window.confirm(
      `Delete ${doctor.full_name}? Doctors linked to staff applications, staff assignments, or appointments cannot be deleted.`
    );
    if (!confirmed) return;

    setDeletingDoctorId(doctor.id);
    setMessage("");
    setErrorMessage("");
    try {
      await apiRequest(`/admin/doctors/${doctor.id}`, { method: "DELETE" });
      setMessage("Doctor record deleted.");
      await loadDoctors();
    } catch (error) {
      if (error.message.includes("delete_admin_doctor")) {
        setErrorMessage("Doctor deletion is not configured yet. Run migration 008 in Supabase first.");
      } else {
        setErrorMessage(`Doctor record could not be deleted: ${error.message}`);
      }
    } finally {
      setDeletingDoctorId("");
    }
  }

  return (
    <>
      <header className="admin-dashboard-header">
        <div>
          <p className="admin-eyebrow">Admin portal</p>
          <h1>Doctor records</h1>
          <p>Manage the doctors available for staff applications and patient bookings.</p>
        </div>
      </header>

      {message && <p className="admin-feedback success" role="status">{message}</p>}
      {errorMessage && <p className="admin-feedback error" role="alert">{errorMessage}</p>}

      <section className="admin-application-section admin-doctor-section" aria-labelledby="admin-doctors-title">
        <div className="admin-list-heading">
          <div>
            <h2 id="admin-doctors-title">Doctor directory</h2>
            <p>Doctor records do not need login accounts.</p>
          </div>
          <button type="button" onClick={loadDoctors} disabled={loading}>
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        <form className="admin-doctor-form" onSubmit={handleAddDoctor}>
          <div>
            <label htmlFor="admin-doctor-name">Doctor name</label>
            <input
              id="admin-doctor-name"
              value={doctorName}
              onChange={(event) => setDoctorName(event.target.value)}
              maxLength={120}
              required
            />
          </div>
          <div>
            <label htmlFor="admin-doctor-specialization">Specialization</label>
            <input
              id="admin-doctor-specialization"
              value={doctorSpecialization}
              onChange={(event) => setDoctorSpecialization(event.target.value)}
              maxLength={120}
              required
            />
          </div>
          <button type="submit" disabled={savingDoctor}>
            {savingDoctor ? "Saving..." : "Add doctor"}
          </button>
        </form>

        {loading ? (
          <p role="status">Loading doctor records...</p>
        ) : doctorList.length === 0 ? (
          <p className="admin-empty">No doctor records yet. Add your first doctor above.</p>
        ) : (
          <ul className="admin-doctor-list">
            {visibleDoctors.map((doctor) => (
              <li key={doctor.id}>
                {editingDoctorId === doctor.id ? (
                  <form
                    className="admin-doctor-edit-form"
                    onSubmit={(event) => saveDoctorEdit(event, doctor.id)}
                  >
                    <div>
                      <label htmlFor={`edit-doctor-name-${doctor.id}`}>Doctor name</label>
                      <input
                        id={`edit-doctor-name-${doctor.id}`}
                        value={editingDoctorName}
                        onChange={(event) => setEditingDoctorName(event.target.value)}
                        maxLength={120}
                        required
                      />
                    </div>
                    <div>
                      <label htmlFor={`edit-doctor-specialization-${doctor.id}`}>Specialization</label>
                      <input
                        id={`edit-doctor-specialization-${doctor.id}`}
                        value={editingDoctorSpecialization}
                        onChange={(event) => setEditingDoctorSpecialization(event.target.value)}
                        maxLength={120}
                        required
                      />
                    </div>
                    <div className="admin-doctor-actions">
                      <button type="submit" disabled={savingDoctorEdit}>
                        {savingDoctorEdit ? "Saving..." : "Save"}
                      </button>
                      <button type="button" onClick={() => setEditingDoctorId("")}>Cancel</button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="admin-doctor-details">
                      <strong>{doctor.full_name}</strong>
                      <span>{doctor.specialization}</span>
                    </div>
                    <div className="admin-doctor-actions">
                      <button type="button" onClick={() => startEditingDoctor(doctor)}>Edit</button>
                      <button
                        type="button"
                        className="admin-doctor-delete"
                        disabled={deletingDoctorId === doctor.id}
                        onClick={() => deleteDoctor(doctor)}
                      >
                        {deletingDoctorId === doctor.id ? "Deleting..." : "Delete"}
                      </button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        {!loading && pageCount > 1 && (
          <nav className="admin-doctor-pagination" aria-label="Doctor directory pages">
            <button
              type="button"
              onClick={() => {
                setCurrentPage((page) => page - 1);
                setEditingDoctorId("");
              }}
              disabled={currentPage === 1}
            >
              Previous
            </button>
            <span aria-live="polite">Page {currentPage} of {pageCount}</span>
            <button
              type="button"
              onClick={() => {
                setCurrentPage((page) => page + 1);
                setEditingDoctorId("");
              }}
              disabled={currentPage === pageCount}
            >
              Next
            </button>
          </nav>
        )}
      </section>
    </>
  );
}

export default AdminDoctors;
