'use server';

import { GoogleGenAI } from '@google/genai';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

export async function extractKeywordsFromResume(formData: FormData): Promise<string[]> {
  const file = formData.get('resume') as File | null;

  if (!file) throw new Error('No resume file provided');

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  
  // Load .env from parent directory
  const envPath = path.resolve(process.cwd(), '../.env');
  if (fs.existsSync(envPath)) {
    const envConfig = fs.readFileSync(envPath, 'utf-8');
    envConfig.split('\n').forEach((line) => {
      const match = line.match(/^([^=]+)=(.*)$/);
      if (match) {
        const key = match[1].trim();
        const value = match[2].trim().replace(/^['"]|['"]$/g, '');
        if (!process.env[key]) {
          process.env[key] = value;
        }
      }
    });
  }

  const apiKey = process.env.LLM_API_KEY;

  if (!apiKey) {
    throw new Error('LLM_API_KEY is not set in environment or ../.env');
  }
  
  const ai = new GoogleGenAI({ apiKey: apiKey });

  // Save the file temporarily to disk to upload via ai.files
  const tmpPath = path.join(os.tmpdir(), `resume-${Date.now()}-${file.name}`);
  fs.writeFileSync(tmpPath, buffer);

  let uploadedFile;
  try {
    let mimeType = file.type;
    if (!mimeType) {
      if (file.name.endsWith('.pdf')) mimeType = 'application/pdf';
      else if (file.name.endsWith('.docx')) mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      else if (file.name.endsWith('.txt')) mimeType = 'text/plain';
      else mimeType = 'application/octet-stream';
    }

    uploadedFile = await ai.files.upload({
      file: tmpPath,
      config: { mimeType },
    });
  } finally {
    // Clean up local temp file
    if (fs.existsSync(tmpPath)) {
      fs.unlinkSync(tmpPath);
    }
  }

  const systemInstruction = `
You are an expert technical recruiter and AI assistant. Your task is to extract the core professional keywords from a candidate's resume.
These keywords will be used to search a database of jobs.
Extract exactly the top 10-15 most important technical skills, tools, frameworks, and job roles.
Output MUST be a raw JSON array of strings. Do not include markdown formatting, just pure JSON.
Example: ["React", "Next.js", "TypeScript", "Frontend Developer", "Node.js"]
  `.trim();

  let keywords: string[] = [];

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash',
      config: {
        systemInstruction: systemInstruction,
        responseMimeType: 'application/json'
      },
      contents: [
        {
          role: 'user',
          parts: [
            { fileData: { fileUri: uploadedFile.uri, mimeType: uploadedFile.mimeType } },
            { text: "Please extract the keywords from my resume." }
          ]
        }
      ],
    });

    let text = response.text || "[]";
    text = text.replace(/^```json/m, '').replace(/^```/m, '').trim();

    keywords = JSON.parse(text);
  } catch (error) {
    console.error('Error extracting keywords:', error);
    throw new Error('Failed to extract keywords from resume');
  }

  // Best practice: Delete the uploaded file from Gemini when done
  if (uploadedFile && uploadedFile.name) {
    try {
      await ai.files.delete({ name: uploadedFile.name });
    } catch (err) {
      console.error('Failed to clean up Gemini file:', err);
    }
  }

  return keywords;
}

