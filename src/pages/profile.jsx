
import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiRequest } from "../lib/api";
import "./profile.css";

function Profile() {
  const [profile, setProfile] = useState({
    full_name: "",
    email: "",
    phone: "",
    birth_date: "",
    address: "",
  });

  const [isEditing, setIsEditing] = useState(false);
  const [message, setMessage] = useState("Loading profile...");
  const [loading, setLoading] = useState(true);

  const navigate = useNavigate();

  useEffect(() => {
    async function loadProfile() {
      try {
        const { user, access } = await apiRequest("/auth/session");
        if (!user) {
          navigate("/login");
          return;
        }

        if (access?.role === "staff") {
          navigate("/staff-dashboard", { replace: true });
          return;
        }
        if (access?.role === "admin") {
          navigate("/admin-dashboard", { replace: true });
          return;
        }

        const { profile: data, email } = await apiRequest("/profile");
        setProfile({
          full_name: data.full_name || "",
          email: email || "",
          phone: data.phone || "",
          birth_date: data.birth_date || "",
          address: data.address || "",
        });
        setMessage("");
      } catch (error) {
        if (error.status === 401) {
          navigate("/login");
          return;
        }
        setMessage(
          error instanceof Error
            ? `Could not load profile: ${error.message}`
            : "Could not load your profile."
        );
      } finally {
        setLoading(false);
      }
    }

    loadProfile();
  }, [navigate]);

  function handleChange(event) {
    const { name, value } = event.target;

    setProfile((previous) => ({
      ...previous,
      [name]: value,
    }));
  }

  async function handleSave(event) {
    event.preventDefault();
    setMessage("Saving...");

    try {
      await apiRequest("/profile", {
        method: "PATCH",
        body: {
          full_name: profile.full_name,
          phone: profile.phone,
          birth_date: profile.birth_date,
          address: profile.address,
        },
      });
      setIsEditing(false);
      setMessage("Profile updated successfully!");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? `Save failed: ${error.message}`
          : "Save failed. Please try again."
      );
      if (error.status === 401) {
        navigate("/login");
      }
    }
  }

  if (loading) {
    return (
      <div className="profile-page">
        <div className="profile-box">
          <p>{message}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="profile-page">
      <div className="profile-box">

        <div className="profile-header">
          <h1>Patient Profile</h1>
          <p>Manage your personal information</p>
        </div>


        <form onSubmit={handleSave}>

          <h2>Personal Information</h2>

          <label>Full Name</label>
          <input
            type="text"
            name="full_name"
            value={profile.full_name}
            onChange={handleChange}
            disabled={!isEditing}
            required
          />

          <label>Email Address</label>
          <input
            type="email"
            value={profile.email}
            readOnly
          />

          <h2 className="additional-heading">
            Additional Information
          </h2>

          <label>Phone Number</label>
          <input
            type="tel"
            name="phone"
            value={profile.phone}
            onChange={handleChange}
            disabled={!isEditing}
          />

          <label>Birth Date</label>
          <input
            type="date"
            name="birth_date"
            value={profile.birth_date}
            onChange={handleChange}
            disabled={!isEditing}
          />

          <label>Address</label>
          <input
            type="text"
            name="address"
            value={profile.address}
            onChange={handleChange}
            disabled={!isEditing}
          />

          {!isEditing ? (
  <button
    type="button"
    className="profile-button"
    onClick={() => setIsEditing(true)}
  >
    Edit Profile
  </button>
) : (
  <div className="profile-actions">
    <button type="submit" className="profile-button">
      Save Changes
    </button>

    <button
      type="button"
      className="cancel-button"
      onClick={() => setIsEditing(false)}
    >
      Cancel
    </button>
  </div>
)}

        </form>

        {message && (
          <p className="profile-message">{message}</p>
        )}

        <Link to="/home" className="profile-home-link">
          Back to Home
        </Link>

      </div>
    </div>
  );
}

export default Profile;
