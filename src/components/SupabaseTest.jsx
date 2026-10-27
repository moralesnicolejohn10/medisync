import React, { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

function SupabaseTest() {
  const [message, setMessage] = useState("Testing connection...");

  useEffect(() => {
    async function checkConnection() {
      const { error } = await supabase.auth.getSession();

      if (error) {
        setMessage("Connection error: " + error.message);
      } else {
        setMessage("Supabase connection successful!");
      }
    }

    checkConnection();
  }, []);

  return <p>{message}</p>;
}

export default SupabaseTest;