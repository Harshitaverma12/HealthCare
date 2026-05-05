import { Severity } from "../types";
import { RouteAnalysis } from "./trafficAnalyzer";

async function callGeminiProxy(payload: any) {
  const response = await fetch('/api/gemini', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || 'Failed to call Gemini proxy');
  }

  return response.json();
}

export interface RouteAnalysis {
  selectedRouteName: string;
  reasoning: string;
  trafficScore: number; // 0-100, lower is better
  estimatedTimeMinutes: number;
  historicalComparison: string;
  tacticalAdvice: string[];
  mapsUrl: string;
}

/**
 * TrafficAnalyzer Service
 * Uses Gemini 2.5 Flash with Google Maps grounding to simulate a 
 * Machine Learning model that analyzes real-time and historical traffic.
 */
export class TrafficAnalyzer {
  static async analyzeOptimalRoute(
    origin: string, 
    destination: string, 
    severity: Severity
  ): Promise<RouteAnalysis | null> {
    try {
      const currentTime = new Date().toLocaleTimeString();
      const currentDay = new Date().toLocaleDateString('en-US', { weekday: 'long' });

      const data = await callGeminiProxy({
        model: "gemini-2.5-flash",
        contents: [{
          role: 'user',
          parts: [{
            text: `
          Perform a Predictive Traffic ML Analysis for:
          - Origin: ${origin}
          - Destination: ${destination}
          - Severity: ${severity}
          - Current Time: ${currentTime} (${currentDay})
          
          Your analysis must synthesize:
          1. Historical data from the previous 7 days (one week) for this specific time and day.
          2. Real-time traffic congestion and incidents.
          3. Optimal tactical routing for emergency vehicles.
          
          IMPORTANT: You MUST include a JSON block in your response with the following structure:
          \`\`\`json
          {
            "selectedRouteName": "string",
            "reasoning": "string (mention historical vs current delta)",
            "trafficScore": number (0-100, 100 is heavy congestion),
            "estimatedTimeMinutes": number,
            "historicalComparison": "string (e.g., '15% faster than last Tuesday')",
            "tacticalAdvice": ["string", "string"]
          }
          \`\`\`
        `
          }]
        }],
        config: {
          systemInstruction: "You are the SwiftLife Predictive Traffic ML Engine. You have access to one week of historical Google Maps traffic data and real-time conditions. Your goal is to provide the absolute fastest route for emergency response. Always provide a JSON block with your findings.",
          tools: [{ googleMaps: {} }]
        }
      });

      const text = data.text || "";
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      
      let analysis;
      if (jsonMatch) {
        try {
          analysis = JSON.parse(jsonMatch[0]);
        } catch (e) {
          console.warn("Failed to parse JSON match, using fallback", e);
        }
      }

      // Fallback if JSON extraction fails
      if (!analysis) {
        analysis = {
          selectedRouteName: "Standard Emergency Route",
          reasoning: text.slice(0, 200) || "Analyzing real-time traffic conditions...",
          trafficScore: 50,
          estimatedTimeMinutes: 15,
          historicalComparison: "Data synthesis in progress",
          tacticalAdvice: ["Maintain high visibility", "Use sirens in congested areas"]
        };
      }
      
      const mapsUrl = data.candidates?.[0]?.groundingMetadata?.groundingChunks?.find((c: any) => c.maps?.uri)?.maps?.uri || 
                      `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;

      return {
        ...analysis,
        mapsUrl
      };
    } catch (error) {
      console.error("Traffic ML Analysis Error:", error);
      return null;
    }
  }
}
