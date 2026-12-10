import express from "express"
import dotenv from "dotenv"
import { ChatGroq } from "@langchain/groq"
import { Client } from "@modelcontextprotocol/client"
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio"

dotenv.config()

const app = express()
const port = process.env.PORT || 5000

app.use(express.json())

const client = new Client({
    name: "Client",
    version: "1.0.0"
})

const ai = new ChatGroq({
    model: "openai/gpt-oss-120b"
})

async function start() {
    const transport = new StdioClientTransport({
        command: process.execPath,
        args: ["server.js"]
    })

    await client.connect(transport)

    // Get MCP tools
    const { tools } = await client.listTools()

    // Bind MCP tools to LLM
    const modelWithTools = ai.bindTools(
        tools.map(t => ({
            type: "function",
            function: {
                name: t.name,
                description: t.description,
                parameters: t.inputSchema
            }
        }))
    )

    app.post("/chat", async (req, res) => {
        try {
            const { prompt } = req.body

            const response = await modelWithTools.invoke([
                {
                    role: "human",
                    content: prompt
                }
            ])

            // Check whether LLM requested a tool
            if (response.tool_calls.length > 0) {
                const tool = response.tool_calls[0]

                // Execute MCP tool
                const toolResult = await client.callTool({
                    name: tool.name,
                    arguments: tool.args
                })

                return res.json(toolResult.content[0].text)
            }

            return res.json(response.content)

        } catch (error) {
            console.error(error)
            return res.status(500).json({
                error: error.message
            })
        }
    })

    app.listen(port, () => {
        console.log(`Server started on port ${port}`)
    })
}

start()