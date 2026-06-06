'use client';

import { useEffect, useState, useMemo, useRef, useCallback, memo } from 'react';
import { toggleApplied, getJobsPaginated } from './actions';
import { extractKeywordsFromResume } from './resume-actions';
import type { SerializedJobListing } from './actions';
import { useTheme } from 'next-themes';
import {
  Search, Briefcase, MapPin, DollarSign, Users, Mail,
  CheckCircle, ExternalLink, TrendingUp, Sun, Moon, FileText,
} from 'lucide-react';

// ─── Module-level constants (not recreated on every render) ───────────────────

const SOURCE_OPTIONS = [
  'All', 'YC', 'Internshala', 'Wellfound', 'HackerNews', 'Unstop',
  'Greenhouse', 'Arbeitnow', 'Ashby', 'Lever', 'BambooHR', 'Workable',
  'RemoteOK', 'WeWorkRemotely',
];
const LOCATION_OPTIONS = ['All', 'Remote', 'Hyderabad', 'Other'];
const STATUS_OPTIONS   = ['All', 'Pending', 'Applied'];
const JOB_TYPE_OPTIONS = ['All', 'Internship', 'Full-Time'];
const TIME_OPTIONS     = ['All', 'Last Hour', 'Last 24 Hours', 'Last 7 Days'];

// ─── Pure utility functions (module-level, never re-created) ──────────────────

function formatTimeAgo(dateStr?: string | Date): string {
  if (!dateStr) return 'Unknown time';
  const diff = (Date.now() - new Date(dateStr).getTime()) / 1000;
  if (diff < 3600)  return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function getMockedApplicants(id: string): number {
  const seed = id.charCodeAt(id.length - 1) || 0;
  return (seed % 45) + 3;
}

function getMockedEmail(company: string): string {
  return `careers@${company.toLowerCase().replace(/[^a-z0-9]/g, '')}.com`;
}

function extractSalaryValue(salaryStr: string | undefined, fallbackCurrency: string) {
  if (!salaryStr) return { usd: 0, raw: 0 };
  const str = salaryStr.toLowerCase().replace(/,/g, '');
  const match = str.match(/\d+(\.\d+)?/);
  if (!match) return { usd: 0, raw: 0 };
  let val = parseFloat(match[0]);

  if (str.match(/\b(lpa|lakh|lakhs)\b/)) val *= 100000;
  else if (str.match(/\d+k\b/)) val *= 1000;
  else if (str.match(/\d+m\b/)) val *= 1000000;

  let multiplier = 1;
  const isINR = str.match(/₹|inr|lpa|lakh/i) || fallbackCurrency === 'INR';
  const isEUR = str.match(/€|eur/i)           || fallbackCurrency === 'EUR';
  const isGBP = str.match(/£|gbp/i)           || fallbackCurrency === 'GBP';

  if (isINR) multiplier = 1 / 80;
  else if (isEUR) multiplier = 1.1;
  else if (isGBP) multiplier = 1.25;

  if (str.match(/\/mo|\bper month\b|\bmonthly\b|\bpm\b/)) val *= 12;
  else if (str.match(/\/hr|\bper hour\b|\bhourly\b/)) val *= 2080;
  else if (str.match(/\/wk|\bper week\b|\bweekly\b/)) val *= 52;

  return { usd: val * multiplier, raw: val };
}

// ─── Skeleton component (module-level → never unmounted/remounted) ────────────

const JobSkeleton = memo(function JobSkeleton() {
  return (
    <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 flex flex-col gap-4 animate-pulse">
      <div className="flex gap-4 items-center">
        <div className="w-10 h-10 rounded-lg bg-zinc-200 dark:bg-zinc-800 shrink-0" />
        <div className="flex-1 space-y-2">
          <div className="h-4 bg-zinc-200 dark:bg-zinc-800 rounded w-3/4" />
          <div className="h-3 bg-zinc-200 dark:bg-zinc-800 rounded w-1/2" />
        </div>
      </div>
      <div className="flex gap-2">
        <div className="h-5 w-16 bg-zinc-200 dark:bg-zinc-800 rounded" />
        <div className="h-5 w-20 bg-zinc-200 dark:bg-zinc-800 rounded" />
        <div className="h-5 w-16 bg-zinc-200 dark:bg-zinc-800 rounded ml-auto" />
      </div>
      <div className="space-y-2 flex-1 mt-1">
        <div className="h-3 bg-zinc-200 dark:bg-zinc-800 rounded w-full" />
        <div className="h-3 bg-zinc-200 dark:bg-zinc-800 rounded w-full" />
        <div className="h-3 bg-zinc-200 dark:bg-zinc-800 rounded w-4/5" />
      </div>
      <div className="grid grid-cols-2 gap-3 bg-zinc-50 dark:bg-zinc-900/50 rounded-lg p-3 border border-zinc-100 dark:border-zinc-800">
        <div className="h-8 bg-zinc-200 dark:bg-zinc-800 rounded" />
        <div className="h-8 bg-zinc-200 dark:bg-zinc-800 rounded" />
        <div className="h-8 bg-zinc-200 dark:bg-zinc-800 rounded" />
        <div className="h-8 bg-zinc-200 dark:bg-zinc-800 rounded" />
      </div>
      <div className="flex gap-2 mt-auto pt-1">
        <div className="flex-1 h-9 bg-zinc-200 dark:bg-zinc-800 rounded-lg" />
        <div className="w-28 h-9 bg-zinc-200 dark:bg-zinc-800 rounded-lg" />
      </div>
    </div>
  );
});

// ─── Job card (memoized to prevent re-renders when other cards update) ─────────

const JobCard = memo(function JobCard({
  job,
  onToggleApplied,
}: {
  job: SerializedJobListing;
  onToggleApplied: (id: string, current: boolean) => void;
}) {
  return (
    <div
      className={`group relative bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 rounded-xl p-6 flex flex-col ${job.applied ? 'opacity-60 grayscale-[50%]' : ''}`}
      style={{ contain: 'layout style' }}
    >
      {/* Card Header */}
      <div className="flex items-start justify-between mb-4">
        <div className="flex gap-4 items-center">
          {job.company_logo ? (
            <div className="w-10 h-10 rounded-lg bg-white p-1 border border-zinc-200 dark:border-zinc-800 shrink-0 overflow-hidden flex items-center justify-center">
              <img
                src={job.company_logo}
                alt={job.company}
                loading="lazy"
                decoding="async"
                className="max-w-full max-h-full object-contain"
              />
            </div>
          ) : (
            <div className="w-10 h-10 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center shrink-0">
              <span className="text-lg font-bold text-zinc-500 dark:text-zinc-400">
                {job.company.charAt(0).toUpperCase()}
              </span>
            </div>
          )}
          <div>
            <h3 className="text-base font-semibold leading-tight line-clamp-1" title={job.title}>
              {job.title}
            </h3>
            <p className="text-zinc-500 dark:text-zinc-400 text-sm mt-0.5 flex items-center gap-1.5">
              <span className="font-medium text-zinc-700 dark:text-zinc-300">{job.company}</span>
              <span className="w-1 h-1 rounded-full bg-zinc-300 dark:bg-zinc-600" />
              <span suppressHydrationWarning>{formatTimeAgo(job.postedAt || job.scrapedAt)}</span>
            </p>
          </div>
        </div>
      </div>

      {/* Tags */}
      <div className="flex flex-wrap gap-2 mb-4">
        <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 text-xs font-medium border border-zinc-200 dark:border-zinc-800">
          {job.source}
        </span>
        <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 text-xs font-medium border border-zinc-200 dark:border-zinc-800">
          {job.is_internship ? 'Internship' : 'Full-Time'}
        </span>
        {(job.isRemote || job.location_type === 'Remote' || job.location?.toLowerCase().includes('remote')) && (
          <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 text-xs font-medium border border-zinc-200 dark:border-zinc-800">
            Remote
          </span>
        )}
        <span className="px-2 py-0.5 rounded bg-green-50 dark:bg-green-950 text-green-700 dark:text-green-400 text-xs font-medium border border-green-200 dark:border-green-900 ml-auto flex items-center gap-1">
          <TrendingUp className="w-3 h-3" /> {job.skills_match_score}% Match
        </span>
      </div>

      {/* Description */}
      <p className="text-sm text-zinc-600 dark:text-zinc-400 line-clamp-3 mb-5 flex-1 leading-relaxed">
        {job.description || 'No detailed description provided. Click "Apply Now" to view the full listing.'}
      </p>

      {/* Metadata Grid */}
      <div className="grid grid-cols-2 gap-y-3 gap-x-2 bg-zinc-50 dark:bg-zinc-900/50 rounded-lg p-3 mb-5 border border-zinc-100 dark:border-zinc-800">
        <div className="flex flex-col">
          <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-medium mb-1 flex items-center gap-1">
            <DollarSign className="w-3 h-3" /> Compensation
          </span>
          <span className="text-xs font-medium truncate text-zinc-900 dark:text-zinc-100" title={job.salary || 'Not specified'}>
            {job.salary || 'Not specified'}
          </span>
        </div>
        <div className="flex flex-col">
          <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-medium mb-1 flex items-center gap-1">
            <MapPin className="w-3 h-3" /> Location
          </span>
          <span className="text-xs font-medium truncate text-zinc-900 dark:text-zinc-100" title={job.location || 'Not specified'}>
            {job.location || 'Not specified'}
          </span>
        </div>
        <div className="flex flex-col">
          <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-medium mb-1 flex items-center gap-1">
            <Users className="w-3 h-3" /> Applicants
          </span>
          <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
            {job.applicant_count || `${getMockedApplicants(job._id)} applied`}
          </span>
        </div>
        <div className="flex flex-col">
          <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-medium mb-1 flex items-center gap-1">
            <Mail className="w-3 h-3" /> Contact
          </span>
          <span
            className="text-xs font-medium truncate text-zinc-900 dark:text-zinc-100"
            title={job.hr_email || getMockedEmail(job.company)}
          >
            {job.hr_email || getMockedEmail(job.company)}
          </span>
        </div>
      </div>

      {/* Actions */}
      <div className="flex gap-2 mt-auto">
        <a
          href={job.direct_apply_link}
          target="_blank"
          rel="noreferrer"
          className="flex-1 bg-zinc-900 dark:bg-white text-white dark:text-black hover:bg-zinc-800 dark:hover:bg-zinc-200 text-sm font-medium py-2 rounded-lg flex items-center justify-center gap-1.5 transition-colors shadow-sm"
        >
          Apply <ExternalLink className="w-3.5 h-3.5" />
        </a>
        <button
          onClick={() => onToggleApplied(job._id, job.applied)}
          className={`px-3 py-2 rounded-lg text-sm font-medium flex items-center justify-center gap-1.5 transition-colors border shadow-sm ${
            job.applied
              ? 'bg-zinc-100 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100'
              : 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-900'
          }`}
        >
          {job.applied ? <><CheckCircle className="w-3.5 h-3.5" /> Applied</> : 'Mark Applied'}
        </button>
      </div>
    </div>
  );
});

// ─── Main component ───────────────────────────────────────────────────────────

type DashboardClientProps = {
  initialJobs: SerializedJobListing[];
};

export default function DashboardClient({ initialJobs }: DashboardClientProps) {
  const [jobs, setJobs]               = useState<SerializedJobListing[]>(initialJobs);
  const { theme, setTheme }           = useTheme();
  const [mounted, setMounted]         = useState(false);
  const [isResumeModalOpen, setIsResumeModalOpen] = useState(false);
  const [resumeFile, setResumeFile]   = useState<File | null>(null);
  const [isMatching, setIsMatching]   = useState(false);

  // Pagination & Fetching state
  const [page, setPage]               = useState(1);
  const [hasMore, setHasMore]         = useState(true);
  const [isFetching, setIsFetching]   = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [totalJobs, setTotalJobs]     = useState(initialJobs.length);
  const observerTarget                = useRef<HTMLDivElement>(null);

  useEffect(() => { setMounted(true); }, []);

  // Filters
  const [searchQuery, setSearchQuery]         = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sources, setSources]                 = useState<string[]>(['All']);
  const [locationType, setLocationType]       = useState<string>('All');
  const [currencyTiers, setCurrencyTiers]     = useState<string[]>(['All']);
  const [minScore, setMinScore]               = useState<number>(0);
  const [debouncedScore, setDebouncedScore]   = useState<number>(0);
  const [status, setStatus]                   = useState<string>('All');
  const [sortBy, setSortBy]                   = useState<string>('Score');
  const [jobType, setJobType]                 = useState<string>('All');
  const [timeFilter, setTimeFilter]           = useState<string>('All');
  const [selectedSalaryRanges, setSelectedSalaryRanges] = useState<string[]>([]);

  // Debounce search — 300 ms wait after last keystroke before hitting the server
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  // Debounce min-score slider — 200 ms
  useEffect(() => {
    const t = setTimeout(() => setDebouncedScore(minScore), 200);
    return () => clearTimeout(t);
  }, [minScore]);

  // Clear salary ranges when major filters change
  useEffect(() => {
    setSelectedSalaryRanges([]);
  }, [currencyTiers, jobType, locationType, sources]);

  // Always-current filter snapshot in a ref — avoids stale closures in async fetchers
  const currentFiltersRef = useRef({
    searchQuery: debouncedSearch,
    sources, locationType, currencyTiers,
    minScore: debouncedScore, status, jobType, timeFilter, sortBy,
  });
  currentFiltersRef.current = {
    searchQuery: debouncedSearch,
    sources, locationType, currencyTiers,
    minScore: debouncedScore, status, jobType, timeFilter, sortBy,
  };

  const fetchJobs = useCallback(async (
    pageNumber: number,
    append: boolean,
    overrideFilters?: typeof currentFiltersRef.current,
  ) => {
    const filters = overrideFilters ?? currentFiltersRef.current;
    try {
      const { jobs: newJobs, hasMore: more, total } = await getJobsPaginated(pageNumber, 20, filters);
      if (append) {
        setJobs(prev => {
          const existingIds = new Set(prev.map(j => j._id));
          return [...prev, ...newJobs.filter(j => !existingIds.has(j._id))];
        });
      } else {
        setJobs(newJobs);
      }
      setHasMore(more);
      setTotalJobs(total);
    } catch (e) {
      console.error(e);
    } finally {
      setIsFetching(false);
      setIsLoadingMore(false);
    }
  }, []); // stable — reads from ref, never stale

  // Re-fetch on filter change (skip first mount — SSR already has data)
  const isFirstMount = useRef(true);
  useEffect(() => {
    if (isFirstMount.current) { isFirstMount.current = false; return; }
    setIsFetching(true);
    setPage(1);
    fetchJobs(1, false, {
      searchQuery: debouncedSearch, sources, locationType, currencyTiers,
      minScore: debouncedScore, status, jobType, timeFilter, sortBy,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, sources, locationType, currencyTiers, debouncedScore, status, jobType, timeFilter, sortBy]);

  // Load-more on page increment
  useEffect(() => {
    if (page > 1) { setIsLoadingMore(true); fetchJobs(page, true); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  // Intersection Observer for infinite scroll
  useEffect(() => {
    const el = observerTarget.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && hasMore && !isFetching && !isLoadingMore) {
          setPage(p => p + 1);
        }
      },
      { threshold: 0.1, rootMargin: '200px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, isFetching, isLoadingMore]);

  const handleToggleApplied = useCallback(async (id: string, current: boolean) => {
    setJobs(prev => prev.map(job => job._id === id ? { ...job, applied: !current } : job));
    await toggleApplied(id, current);
  }, []);

  const handleSourceToggle = useCallback((source: string) => {
    if (source === 'All') { setSources(['All']); return; }
    setSources(prev => {
      const next = prev.filter(s => s !== 'All');
      const updated = next.includes(source) ? next.filter(s => s !== source) : [...next, source];
      return updated.length ? updated : ['All'];
    });
  }, []);

  const resetFilters = useCallback(() => {
    setSearchQuery('');
    setSources(['All']);
    setLocationType('All');
    setCurrencyTiers(['All']);
    setMinScore(0);
    setStatus('All');
    setSortBy('Score');
    setJobType('All');
    setTimeFilter('All');
    setSelectedSalaryRanges([]);
  }, []);

  const handleMatchResume = useCallback(async () => {
    if (!resumeFile) return;
    setIsMatching(true);
    try {
      const formData = new FormData();
      formData.append('resume', resumeFile);
      const keywords = await extractKeywordsFromResume(formData);
      setSearchQuery(keywords.join(' '));
      setIsResumeModalOpen(false);
      setSortBy('Score');
    } catch (err) {
      console.error('Failed to extract keywords', err);
      alert('Failed to analyze resume. Please check the console and ensure the API key is set.');
    } finally {
      setIsMatching(false);
    }
  }, [resumeFile]);

  // Local salary filter (client-side only — too complex for DB)
  const filteredJobs = useMemo(() => {
    if (selectedSalaryRanges.length === 0) return jobs;
    const isINRMode = currencyTiers[0] === 'INR';
    return jobs.filter(job => {
      if (!job.salary) return selectedSalaryRanges.includes('unspecified');
      if (selectedSalaryRanges.length === 1 && selectedSalaryRanges[0] === 'unspecified') return false;
      const val = extractSalaryValue(job.salary, job.currency_tier);
      const valToCheck = isINRMode ? val.raw : val.usd;
      const inRange = selectedSalaryRanges.some(range => {
        if (range === 'unspecified') return false;
        const [lo, hi] = range.split('-').map(Number);
        return valToCheck >= lo && valToCheck <= hi;
      });
      return inRange || selectedSalaryRanges.includes('unspecified');
    });
  }, [jobs, selectedSalaryRanges, currencyTiers]);

  const dynamicSalaryOptions = useMemo(() => {
    const isINRMode = currencyTiers[0] === 'INR';
    const salaries = jobs
      .map(j => extractSalaryValue(j.salary, j.currency_tier))
      .filter(s => s.raw > 0 && s.usd < 2_000_000);

    if (salaries.length === 0) return [{ label: 'Unspecified', value: 'unspecified' }];

    const values = isINRMode ? salaries.map(s => s.raw) : salaries.map(s => s.usd);
    const lo = Math.min(...values);
    const hi = Math.max(...values);

    const fmt = (v: number) => {
      if (isINRMode) {
        if (v >= 100_000) return `${parseFloat((v / 100_000).toFixed(2))} LPA`;
        if (v >= 1_000)   return `${parseFloat((v / 1_000).toFixed(2))}k INR`;
        return `${v} INR`;
      }
      return '$' + (v >= 1_000 ? `${parseFloat((v / 1_000).toFixed(2))}k` : v);
    };

    if (lo === hi) return [{ label: fmt(lo), value: `${lo}-${hi}` }, { label: 'Unspecified', value: 'unspecified' }];

    const rawStep  = (hi - lo) / 4;
    const mag      = Math.pow(10, Math.floor(Math.log10(rawStep || 1)));
    const frac     = rawStep / mag;
    const nice     = frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 2.5 ? 2.5 : frac <= 5 ? 5 : 10;
    const step     = nice * mag;
    let cur        = Math.floor(lo / step) * step;
    const buckets: number[][] = [];
    while (cur < hi && buckets.length < 8) { buckets.push([cur, cur + step]); cur += step; }

    return [
      ...buckets.map(([a, b]) => ({ label: `${fmt(a)} - ${fmt(b)}`, value: `${a}-${b}` })),
      { label: 'Unspecified', value: 'unspecified' },
    ];
  }, [jobs, currencyTiers]);

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 font-sans flex">
      {/* ── Sidebar ── */}
      <aside className="w-80 bg-white dark:bg-zinc-950 border-r border-zinc-200 dark:border-zinc-800 h-screen sticky top-0 overflow-y-auto flex flex-col no-scrollbar">
        <div className="p-6 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-zinc-900 dark:bg-white flex items-center justify-center">
              <Briefcase className="w-4 h-4 text-white dark:text-black" />
            </div>
            <div>
              <h1 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">JobScrape</h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 font-medium tracking-wide">{totalJobs} Jobs Total</p>
            </div>
          </div>

          {mounted && (
            <div className="flex bg-zinc-100 dark:bg-zinc-900 p-1 rounded-lg border border-zinc-200 dark:border-zinc-800">
              <button onClick={() => setTheme('light')} className={`p-1.5 rounded-md transition-colors ${theme === 'light' ? 'bg-white shadow-sm' : 'text-zinc-500 hover:text-zinc-900'}`} aria-label="Light mode">
                <Sun className="w-3.5 h-3.5" />
              </button>
              <button onClick={() => setTheme('dark')} className={`p-1.5 rounded-md transition-colors ${theme === 'dark' ? 'bg-zinc-800 text-white shadow-sm' : 'text-zinc-500 hover:text-zinc-100'}`} aria-label="Dark mode">
                <Moon className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        <div className="p-6 flex-1 flex flex-col gap-8">
          {/* Search */}
          <div className="space-y-3">
            <label className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">Search</label>
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Keywords, role, company..."
                className="w-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-white transition-colors shadow-sm"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
              />
            </div>
          </div>

          {/* Time & Sort */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-3">
              <label className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">Time</label>
              <select className="w-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-white appearance-none shadow-sm" value={timeFilter} onChange={e => setTimeFilter(e.target.value)}>
                {TIME_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            </div>
            <div className="space-y-3">
              <label className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">Sort By</label>
              <select className="w-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-white appearance-none shadow-sm" value={sortBy} onChange={e => setSortBy(e.target.value)}>
                <option value="Score">Best Match</option>
                <option value="Newest First">Newest</option>
                <option value="Company A–Z">A - Z</option>
              </select>
            </div>
          </div>

          {/* Score & Currency */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-3">
              <label className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">Min Match Score</label>
              <div className="flex flex-col gap-2">
                <input
                  type="range" min="0" max="100" step="5"
                  value={minScore}
                  onChange={e => setMinScore(parseInt(e.target.value, 10))}
                  className="w-full accent-zinc-900 dark:accent-white"
                />
                <span className="text-sm text-zinc-600 dark:text-zinc-400">{minScore}% or higher</span>
              </div>
            </div>
            <div className="space-y-3">
              <label className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">Currency</label>
              <select className="w-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-white appearance-none shadow-sm" value={currencyTiers[0] || 'All'} onChange={e => setCurrencyTiers([e.target.value])}>
                <option value="All">All Currencies</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
                <option value="INR">INR (₹)</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
          </div>

          {/* Type & Location */}
          <div className="space-y-3">
            <label className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">Type &amp; Location</label>
            <div className="grid grid-cols-2 gap-3">
              <select className="w-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-white appearance-none shadow-sm" value={jobType} onChange={e => setJobType(e.target.value)}>
                {JOB_TYPE_OPTIONS.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              <select className="w-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-white appearance-none shadow-sm" value={locationType} onChange={e => setLocationType(e.target.value)}>
                {LOCATION_OPTIONS.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
          </div>

          {/* Status */}
          <div className="space-y-3">
            <label className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">Status</label>
            <select className="w-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-white appearance-none shadow-sm" value={status} onChange={e => setStatus(e.target.value)}>
              {STATUS_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>

          {/* Salary Ranges */}
          <div className="space-y-3">
            <label className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider flex items-center justify-between">
              Salary Ranges
              {currencyTiers[0] === 'INR' && <span className="text-[10px] text-zinc-400 font-normal">INR Mode</span>}
            </label>
            <div className="flex flex-col gap-2.5">
              {dynamicSalaryOptions.map(opt => (
                <label key={opt.value} className="flex items-center gap-3 cursor-pointer">
                  <div className={`w-4 h-4 rounded-md border flex items-center justify-center transition-colors ${selectedSalaryRanges.includes(opt.value) ? 'bg-zinc-900 border-zinc-900 dark:bg-zinc-100 dark:border-zinc-100' : 'bg-transparent border-zinc-300 dark:border-zinc-700'}`}>
                    {selectedSalaryRanges.includes(opt.value) && <CheckCircle className="w-3 h-3 text-white dark:text-black" />}
                  </div>
                  <input type="checkbox" className="hidden" checked={selectedSalaryRanges.includes(opt.value)}
                    onChange={() => setSelectedSalaryRanges(prev => prev.includes(opt.value) ? prev.filter(r => r !== opt.value) : [...prev, opt.value])} />
                  <span className={`text-sm font-medium transition-colors ${selectedSalaryRanges.includes(opt.value) ? 'text-zinc-900 dark:text-zinc-100' : 'text-zinc-500 dark:text-zinc-400'}`}>{opt.label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Sources */}
          <div className="space-y-3">
            <label className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">Sources</label>
            <div className="flex flex-col gap-2.5">
              {SOURCE_OPTIONS.map(source => (
                <label key={source} className="flex items-center gap-3 cursor-pointer">
                  <div className={`w-4 h-4 rounded-md border flex items-center justify-center transition-colors ${sources.includes(source) ? 'bg-zinc-900 border-zinc-900 dark:bg-zinc-100 dark:border-zinc-100' : 'bg-transparent border-zinc-300 dark:border-zinc-700'}`}>
                    {sources.includes(source) && <CheckCircle className="w-3 h-3 text-white dark:text-black" />}
                  </div>
                  <input type="checkbox" className="hidden" checked={sources.includes(source)} onChange={() => handleSourceToggle(source)} />
                  <span className={`text-sm font-medium transition-colors ${sources.includes(source) ? 'text-zinc-900 dark:text-zinc-100' : 'text-zinc-500 dark:text-zinc-400'}`}>{source}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="p-6 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950">
          <button onClick={resetFilters} className="w-full py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors shadow-sm">
            Reset Filters
          </button>
        </div>
      </aside>

      {/* ── Main Content ── */}
      <main className="flex-1 flex flex-col h-screen overflow-y-auto">
        {/* Top Header */}
        <div className="sticky top-0 z-10 bg-zinc-50/80 dark:bg-zinc-950/80 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800 px-10 py-6 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold tracking-tight">Explore Opportunities</h2>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
              {isFetching ? 'Updating matches…' : `Showing ${filteredJobs.length} of ${totalJobs} matches based on your preferences`}
            </p>
          </div>
          <button
            onClick={() => setIsResumeModalOpen(true)}
            className="flex items-center gap-2 bg-zinc-900 dark:bg-white text-white dark:text-black px-4 py-2 rounded-lg text-sm font-medium hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-colors shadow-sm"
          >
            <FileText className="w-4 h-4" /> Match with Resume
          </button>
        </div>

        {/* Job Grid */}
        <div className="p-10">
          {isFetching && page === 1 ? (
            <div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3 gap-6">
              {Array.from({ length: 6 }).map((_, i) => <JobSkeleton key={i} />)}
            </div>
          ) : filteredJobs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <div className="w-16 h-16 bg-white dark:bg-zinc-900 rounded-full flex items-center justify-center mb-6 border border-zinc-200 dark:border-zinc-800 shadow-sm">
                <Search className="w-6 h-6 text-zinc-400" />
              </div>
              <h3 className="text-lg font-semibold">No jobs found</h3>
              <p className="text-zinc-500 dark:text-zinc-400 mt-2 text-sm max-w-sm">
                Try adjusting your filters, searching for a different keyword, or expanding your time range.
              </p>
              <button onClick={resetFilters} className="mt-6 px-4 py-2 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 rounded-lg text-sm font-medium transition-colors border border-zinc-200 dark:border-zinc-800 shadow-sm">
                Clear Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3 gap-6">
              {filteredJobs.map(job => (
                <JobCard key={job._id} job={job} onToggleApplied={handleToggleApplied} />
              ))}

              {/* Infinite Scroll sentinel */}
              <div ref={observerTarget} className="col-span-full h-20 flex items-center justify-center">
                {isLoadingMore && <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-zinc-900 dark:border-white" />}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* ── Resume Modal ── */}
      {isResumeModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-950 rounded-xl p-6 w-full max-w-xl border border-zinc-200 dark:border-zinc-800 shadow-xl">
            <h3 className="text-lg font-bold mb-2">Upload your Resume</h3>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mb-6">
              Upload your resume to extract key skills and automatically search the database for matching opportunities.
            </p>

            <label className="flex flex-col items-center justify-center w-full h-40 border-2 border-zinc-300 dark:border-zinc-700 border-dashed rounded-lg cursor-pointer bg-zinc-50 dark:bg-zinc-900/50 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors">
              <div className="flex flex-col items-center justify-center pt-5 pb-6">
                <FileText className="w-8 h-8 text-zinc-400 mb-3" />
                <p className="mb-2 text-sm text-zinc-600 dark:text-zinc-400">
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">Click to upload</span> or drag and drop
                </p>
                <p className="text-xs text-zinc-500">PDF, DOCX, or TXT (Max 5MB)</p>
              </div>
              <input
                type="file"
                className="hidden"
                accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                onChange={e => { if (e.target.files?.[0]) setResumeFile(e.target.files[0]); }}
              />
            </label>

            {resumeFile && (
              <div className="mt-4 p-3 bg-zinc-100 dark:bg-zinc-900 rounded-lg flex items-center justify-between border border-zinc-200 dark:border-zinc-800">
                <div className="flex items-center gap-2 overflow-hidden">
                  <FileText className="w-4 h-4 text-zinc-500 shrink-0" />
                  <span className="text-sm font-medium truncate text-zinc-800 dark:text-zinc-200">{resumeFile.name}</span>
                </div>
                <button onClick={() => setResumeFile(null)} className="text-xs text-red-500 hover:text-red-600 font-medium ml-3 shrink-0">Remove</button>
              </div>
            )}

            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => { setIsResumeModalOpen(false); setResumeFile(null); }}
                className="px-4 py-2 rounded-lg text-sm font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleMatchResume}
                disabled={!resumeFile || isMatching}
                className="bg-zinc-900 dark:bg-white text-white dark:text-black px-4 py-2 rounded-lg text-sm font-medium hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-colors shadow-sm disabled:opacity-50 flex items-center gap-2"
              >
                {isMatching ? 'Analyzing Resume…' : 'Analyze & Match'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
