
const OpenAI = require("openai");

const client = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY
});

async function generateAICommentary(matchData) {
    try {
        const response = await client.responses.create({
            model: "gpt-4.1-mini",
            input: `
You are a cricket match commentator.

Generate one short, exciting, natural cricket commentary sentence.

Match details:
Team 1: ${matchData.team1}
Team 2: ${matchData.team2}
Score: ${matchData.runs}/${matchData.wickets}
Overs: ${matchData.overs}
Run rate: ${matchData.runRate}
Latest ball outcome: ${matchData.outcome}

Do not invent player names.
Keep commentary under 40 words.
`
        });

        return response.output_text;

    } catch (error) {
        console.error("AI commentary error:", error.message);

        return "The match continues! Stay tuned for the next delivery.";
    }
}

module.exports = generateAICommentary;
