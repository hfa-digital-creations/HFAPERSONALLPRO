import { Navigate, useLocation } from 'react-router-dom';

/** Old /marketing, /research, /analytics, /knowledge links → the matching Growth Hub section (keeps ?tab=…). */
export function GrowthRedirect({ section }: { section: string }) {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  params.set('section', section);
  return <Navigate to={`/growth?${params.toString()}`} replace />;
}
