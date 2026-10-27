import React from "react";
import { Link } from "react-router-dom";

function Appointment() {
  return (
    <div>
      <h1>Appointments</h1>

      <p>Appointment booking will be available here.</p>

      <Link to="/">Back to Home</Link>
    </div>
  );
}

export default Appointment;