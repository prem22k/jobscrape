'use client';

import { useEffect, useState, useMemo, useDeferredValue, useRef } from 'react';
import { toggleApplied, getJobsPaginated } from './actions';
import { extractKeywordsFromResume } from './resume-actions';
import type { SerializedJobListing } from './actions';
import { useTheme } from 'next-themes';
import { Search, Briefcase, MapPin, DollarSign, Clock, Users, Mail, CheckCircle, ExternalLink, Filter, TrendingUp, Sun, Moon, FileText } from 'lucide-react';

type DashboardClientProps = {
  initialJobs: SerializedJobListing[];
};

export default function DashboardClient({ initialJobs }: DashboardClientProps) {
  const [jobs, setJobs] = useState<SerializedJobListing[]>(initialJobs);
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [isResumeModalOpen, setIsResumeModalOpen] = useState(false);
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [isMatching, setIsMatching] = useState(false);

  // Pagination & Fetching state
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [isFetching, setIsFetching] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [totalJobs, setTotalJobs] = useState(initialJobs.length);
  const observerTarget = useRef(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const handleMatchResume = async () => {
    if (!resumeFile) return;
    setIsMatching(true);
    try {
      const formData = new FormData();
      formData.append('resume', resumeFile);

      const keywords = await extractKeywordsFromResume(formData);
      
      // We automatically inject these extracted keywords into the search box
      // which will trigger the DB to search for jobs matching these keywords!
      setSearchQuery(keywords.join(' '));
      setIsResumeModalOpen(false);
      setSortBy('Score');
    } catch (err) {
      console.error("Failed to extract keywords", err);
      alert("Failed to analyze resume. Please check the console and ensure the API key is set.");
    } finally {
      setIsMatching(false);
    }
  };

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [sources, setSources] = useState<string[]>(['All']);
  const [locationType, setLocationType] = useState<string>('All');
  const [currencyTiers, setCurrencyTiers] = useState<string[]>(['All']);
  const [minScore, setMinScore] = useState<number>(0);
  const deferredMinScore = useDeferredValue(minScore);
  const [status, setStatus] = useState<string>('All');
  const [sortBy, setSortBy] = useState<string>('Score');
  const [jobType, setJobType] = useState<string>('All'); 
  const [timeFilter, setTimeFilter] = useState<string>('All'); 
  const [selectedSalaryRanges, setSelectedSalaryRanges] = useState<string[]>([]);

  // Clear salary ranges when major filters change to recalculate buckets
  useEffect(() => {
    setSelectedSalaryRanges([]);
  }, [currencyTiers, jobType, locationType, sources]);

  // Keep a ref to always-current filters so the pagination effect never uses stale closures
  const currentFiltersRef = useRef({
    searchQuery: deferredSearchQuery,
    sources,
    locationType,
    currencyTiers,
    minScore: deferredMinScore,
    status,
    jobType,
    timeFilter,
    sortBy,
  });
  // Sync the ref on every render
  currentFiltersRef.current = {
    searchQuery: deferredSearchQuery,
    sources,
    locationType,
    currencyTiers,
    minScore: deferredMinScore,
    status,
    jobType,
    timeFilter,
    sortBy,
  };

  const fetchJobs = async (pageNumber: number, append: boolean = false, overrideFilters?: typeof currentFiltersRef.current) => {
    const filters = overrideFilters ?? currentFiltersRef.current;
    
    try {
      const { jobs: newJobs, hasMore: more, total } = await getJobsPaginated(pageNumber, 20, filters);
      if (append) {
        setJobs(prev => {
          // Avoid appending duplicates if strict mode double fires
          const existingIds = new Set(prev.map(j => j._id));
          const uniqueNew = newJobs.filter(j => !existingIds.has(j._id));
          return [...prev, ...uniqueNew];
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
  };

  // Trigger initial fetch or re-fetch on filter change
  // We use a ref to prevent fetching on the very first mount since initialJobs comes from SSR
  const isFirstMount = useRef(true);
  useEffect(() => {
    if (isFirstMount.current) {
      isFirstMount.current = false;
      return;
    }
    
    setIsFetching(true);
    setPage(1);
    // Pass explicit snapshot of current filters to avoid any closure timing issues
    fetchJobs(1, false, {
      searchQuery: deferredSearchQuery,
      sources,
      locationType,
      currencyTiers,
      minScore: deferredMinScore,
      status,
      jobType,
      timeFilter,
      sortBy,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deferredSearchQuery, sources, locationType, currencyTiers, deferredMinScore, status, jobType, timeFilter, sortBy]);

  // Trigger loading more when page increments — uses the ref so it always has latest filters
  useEffect(() => {
    if (page > 1) {
      setIsLoadingMore(true);
      fetchJobs(page, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);


  // Intersection Observer for Infinite Scroll
  useEffect(() => {
    const observer = new IntersectionObserver(
      entries => {
        if (entries[0].isIntersecting && hasMore && !isFetching && !isLoadingMore) {
          setPage(p => p + 1);
        }
      },
      { threshold: 1.0, rootMargin: '100px' }
    );

    if (observerTarget.current) {
      observer.observe(observerTarget.current);
    }

    return () => {
      if (observerTarget.current) {
        observer.unobserve(observerTarget.current);
      }
    };
  }, [hasMore, isFetching, isLoadingMore]);


  const handleToggleApplied = async (id: string, current: boolean) => {
    setJobs((prev) =>
      prev.map((job) =>
        job._id === id ? { ...job, applied: !current } : job
      )
    );
    await toggleApplied(id, current);
  };

  const handleSourceToggle = (source: string) => {
    if (source === 'All') {
      setSources(['All']);
      return;
    }
    let next = sources.filter((item) => item !== 'All');
    if (next.includes(source)) {
      next = next.filter((item) => item !== source);
    } else {
      next.push(source);
    }
    setSources(next.length ? next : ['All']);
  };

  const resetFilters = () => {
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
  };

  const extractSalaryValue = (salaryStr: string | undefined, fallbackCurrency: string) => {
    if (!salaryStr) return { usd: 0, raw: 0 };
    const str = salaryStr.toLowerCase().replace(/,/g, '');
    const match = str.match(/\d+(\.\d+)?/);
    if (!match) return { usd: 0, raw: 0 };
    let val = parseFloat(match[0]);

    if (str.match(/\b(lpa|lakh|lakhs)\b/)) {
      val *= 100000;
    } else if (str.match(/\d+k\b/)) {
      val *= 1000;
    } else if (str.match(/\d+m\b/)) {
      val *= 1000000;
    }

    let multiplier = 1;
    const isINR = str.match(/₹|inr|lpa|lakh/i) || fallbackCurrency === 'INR';
    const isEUR = str.match(/€|eur/i) || fallbackCurrency === 'EUR';
    const isGBP = str.match(/£|gbp/i) || fallbackCurrency === 'GBP';

    if (isINR) multiplier = 1 / 80;
    else if (isEUR) multiplier = 1.1;
    else if (isGBP) multiplier = 1.25;

    if (str.match(/\/mo|\bper month\b|\bmonthly\b|\bpm\b/)) val *= 12;
    else if (str.match(/\/hr|\bper hour\b|\bhourly\b/)) val *= 2080;
    else if (str.match(/\/wk|\bper week\b|\bweekly\b/)) val *= 52;

    return {
      usd: val * multiplier,
      raw: val 
    };
  };

  const localFilteredJobs = useMemo(() => {
    // We only apply the salary range filter locally, as string currency processing in DB is complex
    return jobs.filter((job) => {
      if (selectedSalaryRanges.length > 0) {
        if (!job.salary) {
          if (!selectedSalaryRanges.includes('unspecified')) return false;
        } else {
          if (selectedSalaryRanges.length === 1 && selectedSalaryRanges[0] === 'unspecified') return false;
          
          const val = extractSalaryValue(job.salary, job.currency_tier);
          const isINRMode = currencyTiers[0] === 'INR';
          const valToCheck = isINRMode ? val.raw : val.usd;

          const matchesRange = selectedSalaryRanges.some(range => {
            if (range === 'unspecified') return false;
            const [min, max] = range.split('-').map(Number);
            return valToCheck >= min && valToCheck <= max;
          });

          if (!matchesRange && !selectedSalaryRanges.includes('unspecified')) {
            return false;
          }
        }
      }
      return true;
    });
  }, [jobs, selectedSalaryRanges, currencyTiers]);

  const deferredSortedJobs = useDeferredValue(localFilteredJobs);

  const sourceOptions = ['All', 'YC', 'Internshala', 'Wellfound', 'HackerNews', 'Unstop', 'Greenhouse', 'Arbeitnow', 'Ashby', 'Lever', 'BambooHR', 'Workable', 'RemoteOK', 'WeWorkRemotely'];
  const locationOptions = ['All', 'Remote', 'Hyderabad', 'Other'];
  const statusOptions = ['All', 'Pending', 'Applied'];
  const jobTypeOptions = ['All', 'Internship', 'Full-Time'];
  const timeOptions = ['All', 'Last Hour', 'Last 24 Hours', 'Last 7 Days'];

  const dynamicSalaryOptions = useMemo(() => {
    const isINRMode = currencyTiers[0] === 'INR';
    const salaries = jobs
      .map(j => extractSalaryValue(j.salary, j.currency_tier))
      .filter(s => s.raw > 0 && s.usd < 2000000);
    
    if (salaries.length === 0) {
      return [{ label: 'Unspecified', value: 'unspecified' }];
    }

    const values = isINRMode ? salaries.map(s => s.raw) : salaries.map(s => s.usd);
    const min = Math.min(...values);
    const max = Math.max(...values);

    const formatCurrency = (val: number) => {
      if (isINRMode) {
        if (val >= 100000) return parseFloat((val / 100000).toFixed(2)) + ' LPA';
        if (val >= 1000) return parseFloat((val / 1000).toFixed(2)) + 'k INR';
        return val + ' INR';
      }
      return '$' + (val >= 1000 ? parseFloat((val / 1000).toFixed(2)) + 'k' : val);
    };

    if (min === max) {
      return [
        { label: formatCurrency(min), value: `${min}-${max}` },
        { label: 'Unspecified', value: 'unspecified' }
      ];
    }

    const range = max - min;
    const rawStep = range / 4;
    const mag = Math.pow(10, Math.floor(Math.log10(rawStep || 1)));
    const fraction = rawStep / mag;
    
    let niceFraction;
    if (fraction <= 1) niceFraction = 1;
    else if (fraction <= 2) niceFraction = 2;
    else if (fraction <= 2.5) niceFraction = 2.5;
    else if (fraction <= 5) niceFraction = 5;
    else niceFraction = 10;
    
    const step = niceFraction * mag;
    let currentMin = Math.floor(min / step) * step;
    
    const buckets = [];
    while (currentMin < max) {
      buckets.push([currentMin, currentMin + step]);
      currentMin += step;
      if (buckets.length > 8) break;
    }

    const options = buckets.map(([bMin, bMax]) => ({
      label: `${formatCurrency(bMin)} - ${formatCurrency(bMax)}`,
      value: `${bMin}-${bMax}`
    }));

    options.push({ label: 'Unspecified', value: 'unspecified' });
    return options;
  }, [jobs, currencyTiers]);

  const formatTimeAgo = (dateStr?: string | Date) => {
    if (!dateStr) return 'Unknown time';
    const diff = (Date.now() - new Date(dateStr).getTime()) / 1000;
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
  };

  const getMockedEmail = (company: string) => `careers@${company.toLowerCase().replace(/[^a-z0-9]/g, '')}.com`;
  const getMockedApplicants = (id: string) => {
    const seed = id.charCodeAt(id.length - 1) || 0;
    return (seed % 45) + 3; 
  };

  const JobSkeleton = () => (
    <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 flex flex-col gap-4 animate-pulse">
      <div className="flex gap-4 items-center">
        <div className="w-10 h-10 rounded-lg bg-zinc-200 dark:bg-zinc-800 shrink-0"></div>
        <div className="flex-1 space-y-2">
          <div className="h-4 bg-zinc-200 dark:bg-zinc-800 rounded w-3/4"></div>
          <div className="h-3 bg-zinc-200 dark:bg-zinc-800 rounded w-1/2"></div>
        </div>
      </div>
      <div className="flex gap-2">
        <div className="h-5 w-16 bg-zinc-200 dark:bg-zinc-800 rounded"></div>
        <div className="h-5 w-20 bg-zinc-200 dark:bg-zinc-800 rounded"></div>
        <div className="h-5 w-16 bg-zinc-200 dark:bg-zinc-800 rounded ml-auto"></div>
      </div>
      <div className="space-y-2 flex-1 mt-1">
        <div className="h-3 bg-zinc-200 dark:bg-zinc-800 rounded w-full"></div>
        <div className="h-3 bg-zinc-200 dark:bg-zinc-800 rounded w-full"></div>
        <div className="h-3 bg-zinc-200 dark:bg-zinc-800 rounded w-4/5"></div>
      </div>
      <div className="grid grid-cols-2 gap-3 bg-zinc-50 dark:bg-zinc-900/50 rounded-lg p-3 border border-zinc-100 dark:border-zinc-800">
        <div className="h-8 bg-zinc-200 dark:bg-zinc-800 rounded"></div>
        <div className="h-8 bg-zinc-200 dark:bg-zinc-800 rounded"></div>
        <div className="h-8 bg-zinc-200 dark:bg-zinc-800 rounded"></div>
        <div className="h-8 bg-zinc-200 dark:bg-zinc-800 rounded"></div>
      </div>
      <div className="flex gap-2 mt-auto pt-1">
        <div className="flex-1 h-9 bg-zinc-200 dark:bg-zinc-800 rounded-lg"></div>
        <div className="w-28 h-9 bg-zinc-200 dark:bg-zinc-800 rounded-lg"></div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 font-sans flex transition-colors duration-200">
      {/* Sidebar */}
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
              <button onClick={() => setTheme('light')} className={`p-1.5 rounded-md transition-all ${theme === 'light' ? 'bg-white shadow-sm' : 'text-zinc-500 hover:text-zinc-900'}`} aria-label="Light mode">
                <Sun className="w-3.5 h-3.5" />
              </button>
              <button onClick={() => setTheme('dark')} className={`p-1.5 rounded-md transition-all ${theme === 'dark' ? 'bg-zinc-800 text-white shadow-sm' : 'text-zinc-500 hover:text-zinc-100'}`} aria-label="Dark mode">
                <Moon className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        <div className="p-6 flex-1 flex flex-col gap-8">
          {/* Search */}
          <div className="space-y-3">
            <label className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider flex items-center gap-2">
              Search
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Keywords, role, company..."
                className="w-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-white transition-all shadow-sm"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>

          {/* Time & Sort Group */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-3">
              <label className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider flex items-center gap-2">
                Time
              </label>
              <select
                className="w-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-white appearance-none shadow-sm"
                value={timeFilter}
                onChange={(e) => setTimeFilter(e.target.value)}
              >
                {timeOptions.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>
            <div className="space-y-3">
              <label className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider flex items-center gap-2">
                Sort By
              </label>
              <select
                className="w-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-white appearance-none shadow-sm"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
              >
                <option value="Score">Best Match</option>
                <option value="Newest First">Newest</option>
                <option value="Company A–Z">A - Z</option>
              </select>
            </div>
          </div>

          {/* Score & Currency Group */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-3">
              <label className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider flex items-center gap-2">
                Min Match Score
              </label>
              <div className="flex flex-col gap-2">
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  value={minScore}
                  onChange={(e) => setMinScore(parseInt(e.target.value, 10))}
                  className="w-full accent-zinc-900 dark:accent-white"
                />
                <span className="text-sm text-zinc-600 dark:text-zinc-400">{minScore}% or higher</span>
              </div>
            </div>
            <div className="space-y-3">
              <label className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider flex items-center gap-2">
                Currency
              </label>
              <select
                className="w-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-white appearance-none shadow-sm"
                value={currencyTiers[0] || 'All'}
                onChange={(e) => setCurrencyTiers([e.target.value])}
              >
                <option value="All">All Currencies</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
                <option value="INR">INR (₹)</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
          </div>

          {/* Core Filters */}
          <div className="space-y-3">
            <label className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">Type & Location</label>
            <div className="grid grid-cols-2 gap-3">
              <select
                className="w-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-white appearance-none shadow-sm"
                value={jobType}
                onChange={(e) => setJobType(e.target.value)}
              >
                {jobTypeOptions.map((type) => (
                  <option key={type} value={type}>{type}</option>
                ))}
              </select>
              <select
                className="w-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-white appearance-none shadow-sm"
                value={locationType}
                onChange={(e) => setLocationType(e.target.value)}
              >
                {locationOptions.map((loc) => (
                  <option key={loc} value={loc}>{loc}</option>
                ))}
              </select>
            </div>
          </div>
          
          <div className="space-y-3">
            <label className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">Status</label>
            <select
              className="w-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-white appearance-none shadow-sm"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              {statusOptions.map((stat) => (
               <option key={stat} value={stat}>{stat}</option>
              ))}
            </select>
          </div>

          <div className="space-y-3">
            <label className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider flex items-center justify-between">
              Salary Ranges
              {currencyTiers[0] === 'INR' && <span className="text-[10px] text-zinc-400 font-normal">INR Mode</span>}
            </label>
            <div className="flex flex-col gap-2.5">
              {dynamicSalaryOptions.map((opt) => (
                <label key={opt.value} className="flex items-center gap-3 group cursor-pointer">
                  <div className={`w-4 h-4 rounded-md border flex items-center justify-center transition-all ${selectedSalaryRanges.includes(opt.value) ? 'bg-zinc-900 border-zinc-900 dark:bg-zinc-100 dark:border-zinc-100' : 'bg-transparent border-zinc-300 dark:border-zinc-700'}`}>
                    {selectedSalaryRanges.includes(opt.value) && <CheckCircle className="w-3 h-3 text-white dark:text-black" />}
                  </div>
                  <input 
                    type="checkbox" 
                    className="hidden" 
                    checked={selectedSalaryRanges.includes(opt.value)} 
                    onChange={() => {
                      setSelectedSalaryRanges(prev => 
                        prev.includes(opt.value) ? prev.filter(r => r !== opt.value) : [...prev, opt.value]
                      )
                    }} 
                  />
                  <span className={`text-sm font-medium ${selectedSalaryRanges.includes(opt.value) ? 'text-zinc-900 dark:text-zinc-100' : 'text-zinc-500 dark:text-zinc-400'} transition-colors`}>{opt.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <label className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">Sources</label>
            <div className="flex flex-col gap-2.5">
              {sourceOptions.map((source) => (
                <label key={source} className="flex items-center gap-3 group cursor-pointer">
                  <div className={`w-4 h-4 rounded-md border flex items-center justify-center transition-all ${sources.includes(source) ? 'bg-zinc-900 border-zinc-900 dark:bg-zinc-100 dark:border-zinc-100' : 'bg-transparent border-zinc-300 dark:border-zinc-700'}`}>
                    {sources.includes(source) && <CheckCircle className="w-3 h-3 text-white dark:text-black" />}
                  </div>
                  <input type="checkbox" className="hidden" checked={sources.includes(source)} onChange={() => handleSourceToggle(source)} />
                  <span className={`text-sm font-medium ${sources.includes(source) ? 'text-zinc-900 dark:text-zinc-100' : 'text-zinc-500 dark:text-zinc-400'} transition-colors`}>{source}</span>
                </label>
              ))}
            </div>
          </div>

        </div>

        <div className="p-6 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950">
          <button
            onClick={resetFilters}
            className="w-full py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-all shadow-sm"
          >
            Reset Filters
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col h-screen overflow-y-auto">
        
        {/* Top Header */}
        <div className="sticky top-0 z-10 bg-zinc-50/80 dark:bg-zinc-950/80 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800 px-10 py-6 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold tracking-tight">Explore Opportunities</h2>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
              {isFetching ? 'Updating matches...' : `Showing ${deferredSortedJobs.length} of ${totalJobs} matches based on your preferences`}
            </p>
          </div>
          <button
            onClick={() => setIsResumeModalOpen(true)}
            className="flex items-center gap-2 bg-zinc-900 dark:bg-white text-white dark:text-black px-4 py-2 rounded-lg text-sm font-medium hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-colors shadow-sm"
          >
            <FileText className="w-4 h-4" />
            Match with Resume
          </button>
        </div>

        {/* Job Grid */}
        <div className="p-10">
          {isFetching && page === 1 ? (
            <div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3 gap-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <JobSkeleton key={i} />
              ))}
            </div>
          ) : deferredSortedJobs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <div className="w-16 h-16 bg-white dark:bg-zinc-900 rounded-full flex items-center justify-center mb-6 border border-zinc-200 dark:border-zinc-800 shadow-sm">
                <Search className="w-6 h-6 text-zinc-400" />
              </div>
              <h3 className="text-lg font-semibold">No jobs found</h3>
              <p className="text-zinc-500 dark:text-zinc-400 mt-2 text-sm max-w-sm">Try adjusting your filters, searching for a different keyword, or expanding your time range.</p>
              <button onClick={resetFilters} className="mt-6 px-4 py-2 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 rounded-lg text-sm font-medium transition-colors border border-zinc-200 dark:border-zinc-800 shadow-sm">Clear Filters</button>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3 gap-6">
              {deferredSortedJobs.map((job) => (
                <div key={job._id} className={`group relative bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 rounded-xl p-6 transition-all duration-200 hover:shadow-sm flex flex-col ${job.applied ? 'opacity-60 grayscale-[50%]' : ''}`}>
                  
                  {/* Card Header */}
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex gap-4 items-center">
                      {job.company_logo ? (
                        <div className="w-10 h-10 rounded-lg bg-white p-1 border border-zinc-200 dark:border-zinc-800 shrink-0 overflow-hidden flex items-center justify-center">
                          <img src={job.company_logo} alt={job.company} className="max-w-full max-h-full object-contain" />
                        </div>
                      ) : (
                        <div className="w-10 h-10 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center shrink-0">
                          <span className="text-lg font-bold text-zinc-500 dark:text-zinc-400">{job.company.charAt(0).toUpperCase()}</span>
                        </div>
                      )}
                      <div>
                        <h3 className="text-base font-semibold leading-tight line-clamp-1" title={job.title}>
                          {job.title}
                        </h3>
                        <p className="text-zinc-500 dark:text-zinc-400 text-sm mt-0.5 flex items-center gap-1.5">
                          <span className="font-medium text-zinc-700 dark:text-zinc-300">{job.company}</span>
                          <span className="w-1 h-1 rounded-full bg-zinc-300 dark:bg-zinc-600"></span>
                          <span suppressHydrationWarning>{formatTimeAgo(job.postedAt || job.scrapedAt)}</span>
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Tags */}
                  <div className="flex flex-wrap gap-2 mb-4">
                    <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 text-xs font-medium border border-zinc-200 dark:border-zinc-800">{job.source}</span>
                    {job.is_internship ? (
                      <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 text-xs font-medium border border-zinc-200 dark:border-zinc-800">Internship</span>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 text-xs font-medium border border-zinc-200 dark:border-zinc-800">Full-Time</span>
                    )}
                    {(job.isRemote || job.location_type === 'Remote' || job.location?.toLowerCase().includes('remote')) && (
                      <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 text-xs font-medium border border-zinc-200 dark:border-zinc-800">Remote</span>
                    )}
                    <span className="px-2 py-0.5 rounded bg-green-50 dark:bg-green-950 text-green-700 dark:text-green-400 text-xs font-medium border border-green-200 dark:border-green-900 ml-auto flex items-center gap-1">
                      <TrendingUp className="w-3 h-3" /> {job.skills_match_score}% Match
                    </span>
                  </div>

                  {/* Description */}
                  <p className="text-sm text-zinc-600 dark:text-zinc-400 line-clamp-3 mb-5 flex-1 leading-relaxed">
                    {job.description || 'No detailed description provided. Please click "Apply Now" to view the full details on the original listing page.'}
                  </p>

                  {/* Metadata Grid */}
                  <div className="grid grid-cols-2 gap-y-3 gap-x-2 bg-zinc-50 dark:bg-zinc-900/50 rounded-lg p-3 mb-5 border border-zinc-100 dark:border-zinc-800">
                    <div className="flex flex-col">
                      <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-medium mb-1 flex items-center gap-1"><DollarSign className="w-3 h-3" /> Compensation</span>
                      <span className="text-xs font-medium truncate text-zinc-900 dark:text-zinc-100" title={job.salary || 'Not specified'}>{job.salary || 'Not specified'}</span>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-medium mb-1 flex items-center gap-1"><MapPin className="w-3 h-3" /> Location</span>
                      <span className="text-xs font-medium truncate text-zinc-900 dark:text-zinc-100" title={job.location || 'Not specified'}>{job.location || 'Not specified'}</span>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-medium mb-1 flex items-center gap-1"><Users className="w-3 h-3" /> Applicants</span>
                      <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100">{job.applicant_count || `${getMockedApplicants(job._id)} applied`}</span>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-medium mb-1 flex items-center gap-1"><Mail className="w-3 h-3" /> Contact</span>
                      <span className="text-xs font-medium truncate text-zinc-900 dark:text-zinc-100" title={job.hr_email || getMockedEmail(job.company)}>{job.hr_email || getMockedEmail(job.company)}</span>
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
                      onClick={() => handleToggleApplied(job._id, job.applied)}
                      className={`px-3 py-2 rounded-lg text-sm font-medium flex items-center justify-center gap-1.5 transition-all border shadow-sm ${
                        job.applied 
                          ? 'bg-zinc-100 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100' 
                          : 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-900'
                      }`}
                    >
                      {job.applied ? (
                        <><CheckCircle className="w-3.5 h-3.5" /> Applied</>
                      ) : (
                        'Mark Applied'
                      )}
                    </button>
                  </div>

                </div>
              ))}
              
              {/* Infinite Scroll target */}
              <div ref={observerTarget} className="col-span-full h-20 flex items-center justify-center">
                {isLoadingMore && <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-zinc-900 dark:border-white"></div>}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Resume Modal */}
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
                onChange={(e) => {
                  if (e.target.files?.[0]) setResumeFile(e.target.files[0]);
                }}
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
                onClick={() => {
                  setIsResumeModalOpen(false);
                  setResumeFile(null);
                }}
                className="px-4 py-2 rounded-lg text-sm font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleMatchResume}
                disabled={!resumeFile || isMatching}
                className="bg-zinc-900 dark:bg-white text-white dark:text-black px-4 py-2 rounded-lg text-sm font-medium hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-colors shadow-sm disabled:opacity-50 flex items-center gap-2"
              >
                {isMatching ? 'Analyzing Resume...' : 'Analyze & Match'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
