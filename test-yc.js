import axios from "axios";
(async () => {
  try {
    const res = await axios.post("https://www.workatastartup.com/companies/search", {
      page: 1,
      query: '',
      filters: {
        isHiring: true,
        role: 'software-engineer',
        remote: 'any',
        jobType: 'any',
        visa: 'any',
        batch: [],
        industry: [],
        region: [],
        tags: [],
      }
    }, {
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "Cookie": "_bf_session_key=7HGxM3gXLwX2%2FzHzGIiEoQZT9WVRGNSsCpxFQ6RHQSWK16OJIssbej%2FCBt1LKhMtmAIhqPPihqMn8ziKfGL72Lr74%2FJCsjN9VHj%2FOlH2rDdTSVqYsFjaybOarbUvLVZJ8gVS9tyLAwEbp4c0CPlFSbx%2BtbCR7chrMcDw9rlqRSItMt3u6E6AMffjC68C8S8miopOVOqff%2F5fzhwFNIYOsTFXRdS14%2F3O0TDsmMO1YwGmYdPRuoohQ4w1ivLom6j1BhSTLbLJGCEfemCc02tCy27haR3uRSw%3D--136BwGRwB2GalEBu--ssRNU52fDzcvv4hxRjDflA%3D%3D",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        "Referer": "https://www.workatastartup.com/companies",
        "X-Requested-With": "XMLHttpRequest"
      }
    });
    console.log("Success! Found companies:", res.data.companies?.length);
  } catch (err) {
    console.error("Error:", err.response?.status, err.message);
  }
})();
