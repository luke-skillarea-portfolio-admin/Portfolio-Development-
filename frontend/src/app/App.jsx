import { Routes, Route } from "react-router-dom";
import Feed from "../pages/Feed";
import Profile from "../pages/Profile.jsx";

export default function App() {
   return (
       <Routes>
          <Route path="/" element={<Feed />} />
          <Route path="/profile" element={<Profile />} />
       </Routes>
   );
}
