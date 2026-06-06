import { getJobs } from './actions';
import DashboardClient from './page-client';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const jobs = await getJobs();

  return <DashboardClient initialJobs={jobs} />;
}
