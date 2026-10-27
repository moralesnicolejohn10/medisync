import SupabaseTest from "./components/SupabaseTest.jsx";

import React from "react";
import {
  BrowserRouter,
  Routes,
  Route
} from "react-router-dom";

import Home from "./pages/home.jsx";
import Doctors from "./pages/doctors.jsx";
import Appointment from "./pages/appointment.jsx";
import Login from "./pages/logIn.jsx";
import Signup from "./pages/signUp.jsx";
import Profile from "./pages/profile.jsx";

function App() {
  return (
    <BrowserRouter>
        <SupabaseTest />
      <Routes>

        <Route
          path="/"
          element={<Home />}
        />

        <Route
          path="/doctors"
          element={<Doctors />}
        />

        <Route
          path="/appointment"
          element={<Appointment />}
        />

        <Route
          path="/profile"
          element={<Profile />}
        />

    <Route
  path="/login"
  element={<Login />}
/>

        <Route
          path="/signUp"
          element={<Signup />}
        />

      </Routes>

    </BrowserRouter>
  );
}

export default App;