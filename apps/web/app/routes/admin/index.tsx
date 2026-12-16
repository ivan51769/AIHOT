import { redirect } from "react-router";
import { withBasePath } from "../../lib/base-path";

/** The admin opens on the sources: the first thing a new site sets up and the list to watch. */
export function loader() {
  throw redirect(withBasePath("/admin/sources"));
}

export default function AdminIndex() {
  return null;
}
