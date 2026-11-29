"use server";

import { db } from "@/lib/prisma";
import { auth } from "@clerk/nextjs/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash-latest" });

export const generateAIInsights = async (industry) => {
  const prompt = `
          Analyze the current state of the ${industry} industry and provide insights in ONLY the following JSON format without any additional notes or explanations:
          {
            "salaryRanges": [
              { "role": "string", "min": number, "max": number, "median": number, "location": "string" }
            ],
            "growthRate": number,
            "demandLevel": "High" | "Medium" | "Low",
            "topSkills": ["skill1", "skill2"],
            "marketOutlook": "Positive" | "Neutral" | "Negative",
            "keyTrends": ["trend1", "trend2"],
            "recommendedSkills": ["skill1", "skill2"]
          }
          
          IMPORTANT: Return ONLY the JSON. No additional text, notes, or markdown formatting.
          Include at least 5 common roles for salary ranges.
          Growth rate should be a percentage.
          Include at least 5 skills and trends.
        `;

  try {
    const result = await model.generateContent(prompt);
    const response = result.response;
    const text = response.text();
    const cleanedText = text.replace(/```(?:json)?\n?/g, "").trim();

    const parsed = JSON.parse(cleanedText);
    // Normalize enum values to match Prisma schema (uppercase)
    return {
      ...parsed,
      demandLevel: parsed.demandLevel?.toUpperCase() || "MEDIUM",
      marketOutlook: parsed.marketOutlook?.toUpperCase() || "NEUTRAL",
    };
  } catch (error) {
    console.error(`Error generating AI insights for industry "${industry}":`, error.message);
    // Return sensible default values if API call fails
    return {
      salaryRanges: [
        { role: "Junior", min: 40000, max: 60000, median: 50000, location: "USA" },
        { role: "Mid-Level", min: 70000, max: 100000, median: 85000, location: "USA" },
        { role: "Senior", min: 110000, max: 160000, median: 135000, location: "USA" },
      ],
      growthRate: 5,
      demandLevel: "MEDIUM",
      topSkills: ["Communication", "Problem-Solving", "Leadership", "Technical Skills", "Adaptability"],
      marketOutlook: "POSITIVE",
      keyTrends: ["Digital Transformation", "Remote Work", "Skill Development", "Industry Evolution", "Market Growth"],
      recommendedSkills: ["Project Management", "Team Collaboration", "Continuous Learning", "Industry Knowledge", "Professional Development"],
    };
  }
};

export async function getIndustryInsights() {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");

  const user = await db.user.findUnique({
    where: { clerkUserId: userId },
    include: {
      industryInsight: true,
    },
  });

  if (!user) throw new Error("User not found");
  if (!user.industry) throw new Error("User has not selected an industry");

  // If insights already exist, return them
  if (user.industryInsight) {
    return user.industryInsight;
  }

  // If no insights exist, generate them
  try {
    const insights = await generateAIInsights(user.industry);

    const industryInsight = await db.industryInsight.create({
      data: {
        industry: user.industry,
        salaryRanges: insights.salaryRanges || [],
        growthRate: insights.growthRate || 0,
        demandLevel: insights.demandLevel || "MEDIUM",
        topSkills: insights.topSkills || [],
        marketOutlook: insights.marketOutlook || "NEUTRAL",
        keyTrends: insights.keyTrends || [],
        recommendedSkills: insights.recommendedSkills || [],
        nextUpdate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    return industryInsight;
  } catch (error) {
    console.error(`Error generating insights for industry ${user.industry}:`, error.message);
    // Return a default insights object if generation fails
    return {
      id: `default-${Date.now()}`,
      industry: user.industry,
      salaryRanges: [],
      growthRate: 0,
      demandLevel: "MEDIUM",
      topSkills: [],
      marketOutlook: "NEUTRAL",
      keyTrends: [],
      recommendedSkills: [],
      lastUpdated: new Date(),
      nextUpdate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    };
  }
}
