import { createClient } from "https://esm.sh/@supabase/supabase-js@2.120.0";
import { initializeCloudSync } from "./cloud.js";

initializeCloudSync(createClient);
document.getElementById("cloudAuthBtn").disabled = false;
