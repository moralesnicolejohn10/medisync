import React from "react";
import { Link } from "react-router-dom";

function Doctors() {
  return (
    <div>
      <h1>Doctors</h1>

      <p>Available doctors will be displayed here.</p>

      <Link to="/">Back to Home</Link>
    </div>
  );
}

export default Doctors;