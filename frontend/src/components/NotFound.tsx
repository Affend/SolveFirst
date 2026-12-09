import { Link } from "@tanstack/react-router";
import { Layout } from "./Layout";

export function NotFound() {
  return (
    <Layout>
      <div className="notice">
        <p>This page doesn't exist.</p>
        <Link to="/upload">Go to upload</Link>
      </div>
    </Layout>
  );
}
