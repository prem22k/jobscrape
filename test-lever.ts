import axios from 'axios';

async function testLever() {
  const companies = ['cohere', 'perplexity', 'together', 'pinecone', 'weaviate'];
  for (const slug of companies) {
    try {
      console.log(`Fetching Lever for ${slug}...`);
      const url = `https://api.lever.co/v0/postings/${slug}`;
      const response = await axios.get(url);
      console.log(`${slug}: ${response.data.length} jobs found`);
    } catch (error: any) {
      console.error(`${slug} failed with status: ${error.response?.status}`);
    }
  }
}
testLever();
