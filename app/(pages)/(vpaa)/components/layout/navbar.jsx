"use client";

import DashboardNavbar from "@/components/layout/DashboardNavbar";

export default function Navbar(props) {
  return (
    <DashboardNavbar
      {...props}
      settingsHref="/vpaa/settings"
      fallbackInitial="V"
      fallbackName="VPAA"
    />
  );
}
