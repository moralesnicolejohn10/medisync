import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useNavigate } from "react-router-dom";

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

  async function handleLogout() {
  const { error } = await supabase.auth.signOut();

  if (error) {
    setMessage("Logout failed: " + error.message);
    return;
  }

  navigate("/login");
}

  useEffect(() => {
    async function loadProfile() {
      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError || !authData.user) {
        navigate("/login");
        return;
      }

      const user = authData.user;

      const { data, error } = await supabase
        .from("profiles")
        .select("full_name, phone, birth_date, address")
        .eq("id", user.id)
        .single();

      if (error) {
        setMessage("Could not load profile: " + error.message);
      } else {
        setProfile({
          full_name: data.full_name || "",
          email: user.email || "",
          phone: data.phone || "",
          birth_date: data.birth_date || "",
          address: data.address || "",
        });
        setMessage("");
      }

      setLoading(false);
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
    
    const { data: authData, error: authError } =
      await supabase.auth.getUser();

    if (authError || !authData.user) {
      setMessage("Please log in again.");
      navigate("/login");
      return;
    }

    const { error } = await supabase
      .from("profiles")
      .update({
        full_name: profile.full_name,
        phone: profile.phone || null,
        birth_date: profile.birth_date || null,
        address: profile.address || null,
      })
      .eq("id", authData.user.id);

    if (error) {
      setMessage("Save failed: " + error.message);
      return;
    }

    setIsEditing(false);
    setMessage("Profile updated successfully!");
  }

  if (loading) {
    return <p>{message}</p>;
  }

  return (
    <div className="profile-page">
      <h1>Patient Profile</h1>

      <button type="button" onClick={handleLogout}>
  Logout
</button>

      <form onSubmit={handleSave}>
        <label>Full Name</label>
        <input
          type="text"
          name="full_name"
          value={profile.full_name}
          onChange={handleChange}
          disabled={!isEditing}
          required
        />

        <br /><br />

        <label>Email</label>
        <input
          type="email"
          value={profile.email}
          readOnly
        />

        <br /><br />

        <h2>Additional Information</h2>

        <label>Phone Number</label>
        <input
          type="tel"
          name="phone"
          value={profile.phone}
          onChange={handleChange}
          disabled={!isEditing}
        />

        <br /><br />

        <label>Birth Date</label>
        <input
          type="date"
          name="birth_date"
          value={profile.birth_date}
          onChange={handleChange}
          disabled={!isEditing}
        />

        <br /><br />

        <label>Address</label>
        <input
          type="text"
          name="address"
          value={profile.address}
          onChange={handleChange}
          disabled={!isEditing}
        />

        <br /><br />

        {!isEditing ? (
          <button
            type="button"
            onClick={() => setIsEditing(true)}
          >
            Edit Profile
          </button>
        ) : (
          <>
            <button type="submit">Save Changes</button>{" "}
            <button
              type="button"
              onClick={() => setIsEditing(false)}
            >
              Cancel
            </button>
          </>
        )}
      </form>

      <p>{message}</p>
      <Link to="/">Back to Home</Link>
    </div>
    
  );
}

export default Profile;