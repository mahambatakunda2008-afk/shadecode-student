import WorkmatePage from "../workmate/page";

// Keep the canonical Verify URL fully rendered on-device. A server redirect
// would require a network round-trip and break direct offline navigation.
export default function CortexVerifyPage() {
  return <WorkmatePage />;
}
