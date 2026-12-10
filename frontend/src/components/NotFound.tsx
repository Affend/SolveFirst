import { Link } from "@tanstack/react-router";
import { Layout } from "./Layout";

export function NotFound() {
  return (
    <Layout>
      <div className="app-notice">
        <p className="mb-3">This page doesn't exist.</p>
        <Link to="/upload" className="app-link">
          Go to upload
        </Link>
      </div>
    </Layout>
  );
}
