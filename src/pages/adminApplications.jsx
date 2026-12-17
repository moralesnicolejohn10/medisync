import React, { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../lib/api";

function AdminApplications() {
  const [applications, setApplications] = useState([]);
  const [doctors, setDoctors] = useState({});
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState("");
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const loadApplications = useCallback(async () => {
    setLoading(true);
    setErrorMessage("");

    try {
      const { applications: applicationData, doctors: doctorData } =
        await apiRequest("/admin/applications");
      setApplications(applicationData || []);
      setDoctors(Object.fromEntries((doctorData || []).map((doctor) => [doctor.id, doctor])));
    } catch {
      setErrorMessage("Could not load applications or doctor details. Check database permissions and refresh.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadApplications();
  }, [loadApplications]);

  async function handleReview(applicationId, decision) {
    setProcessingId(applicationId);
    setMessage("");
    setErrorMessage("");

    try {
      await apiRequest(`/admin/applications/${applicationId}/review`, {
        method: "POST",
        body: { decision },
      });

      setApplications((current) =>
        current.filter((application) => application.profile_id !== applicationId)
      );
      setMessage(
        decision === "approved"
          ? "Application approved and doctor assignment saved. The applicant can now log in; no email notification is configured."
          : "Application rejected. The doctor is available for another application."
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "This application could not be reviewed. Refresh and try again."
      );
    } finally {
      setProcessingId("");
    }
  }

  return (
    <>
      <header className="admin-dashboard-header">
        <div>
          <p className="admin-eyebrow">Admin portal</p>
          <h1>Staff applications</h1>
          <p>Review and decide on staff access requests.</p>
        </div>
      </header>

      {message && <p className="admin-feedback success" role="status">{message}</p>}
      {errorMessage && <p className="admin-feedback error" role="alert">{errorMessage}</p>}

      <section className="admin-application-section" aria-labelledby="admin-pending-title">
        <div className="admin-list-heading">
          <div>
            <h2 id="admin-pending-title">Pending applications</h2>
            <p>Verify the applicant details before approving access.</p>
          </div>
          <button type="button" onClick={loadApplications} disabled={loading}>
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        {loading ? (
          <p role="status">Loading applications...</p>
        ) : applications.length === 0 ? (
          <p className="admin-empty">There are no pending staff applications.</p>
        ) : (
          <ul className="admin-application-list">
            {applications.map((application) => {
              const doctor = doctors[application.requested_doctor_id];
              return (
                <li className="admin-application-card" key={application.profile_id}>
                  <div>
                    <h3>{application.full_name}</h3>
                    <p>{application.email}</p>
                    <p><strong>Employee ID:</strong> {application.employee_id || "Not provided"}</p>
                    <p>
                      <strong>Requested doctor:</strong>{" "}
                      {doctor ? `${doctor.full_name} — ${doctor.specialization}` : "Doctor record unavailable"}
                    </p>
                    <time dateTime={application.submitted_at}>
                      Submitted {new Date(application.submitted_at).toLocaleString()}
                    </time>
                  </div>
                  <div className="admin-application-actions">
                    <button
                      type="button"
                      className="admin-approve"
                      disabled={processingId === application.profile_id || !application.employee_id || !doctor}
                      onClick={() => handleReview(application.profile_id, "approved")}
                    >
                      {processingId === application.profile_id ? "Saving..." : "Approve"}
                    </button>
                    <button
                      type="button"
                      className="admin-reject"
                      disabled={processingId === application.profile_id}
                      onClick={() => handleReview(application.profile_id, "rejected")}
                    >
                      Reject
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}

export default AdminApplications;
