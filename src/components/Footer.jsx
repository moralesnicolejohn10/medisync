import React from "react";
import "./Footer.css";

function Footer() {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div className="footer-brand">
          <strong>MediSync</strong>
          <span>Care coordination for patients and hospital teams.</span>
        </div>
        <p className="footer-copy">
          &copy; {new Date().getFullYear()} MediSync. All rights reserved.
        </p>
      </div>
    </footer>
  );
}

export default Footer;