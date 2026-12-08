import { readSessionFromRequest } from '../../../../server/auth';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

type DocSlot = 'beneficiary' | 'mother_guardian' | 'residence' | 'father' | 'household' | 'generic';

const SLOT_INSTRUCTIONS: Record<DocSlot, string> = {
  beneficiary:
    'Este documento pertence à CRIANÇA / BENEFICIÁRIO(A) (ex.: Certidão de Nascimento, RG/CIN da criança ou Cartão SUS). ' +
    'Extraia os dados da criança em "beneficiary" (name, birth, sex, sus). ' +
    'MUITO IMPORTANTE: Se o documento for Certidão de Nascimento ou RG da criança e mostrar FILIAÇÃO (nome da mãe e/ou do pai), preencha também "mother.name" e "father.name"!',
  mother_guardian:
    'Este documento pertence à MÃE / RESPONSÁVEL PRINCIPAL (ex.: RG, CIN, CNH ou CPF — frente ou verso). ' +
    'Extraia os dados do TITULAR do documento em "mother" (name, birth, cpf, rg, rgIssuer, phone, email). ' +
    'ATENÇÃO: NÃO coloque os pais do titular (filiação no verso do RG da mãe) como mãe/pai do beneficiário; extraia APENAS os dados do titular deste documento!',
  residence:
    'Este documento é um COMPROVANTE DE RESIDÊNCIA (ex.: conta de energia Equatorial Alagoas, conta de água Casal, internet, boleto ou correspondência). ' +
    'Extraia cuidadosamente o endereço completo em "address" (street incluindo rua/sítio/povoado/bairro, addressNumber, neighborhood, city, state por extenso ex. Alagoas, zip no formato 00000-000).',
  father:
    'Este documento pertence ao PAI da criança (ex.: RG, CNH ou CPF). ' +
    'Extraia os dados do titular em "father" (name, birth, cpf, phone). Não extraia a filiação do pai.',
  household:
    'Este documento pertence a OUTRO MORADOR da residência (irmão, irmã, avó, padrasto, etc.). ' +
    'Extraia o titular em "otherPeople" com name, birth e relationship (se visível).',
  generic:
    'Documento brasileiro para cadastro social. Identifique o tipo de documento e extraia com precisão todos os campos legíveis (beneficiary, mother, father, address, extras).',
};

const SYSTEM_PROMPT = `Você é um leitor especialista de documentos oficiais brasileiros (RG, CIN, CNH, Certidão de Nascimento, Cartão SUS, Comprovante de Residência / Equatorial / Casal).
Responda APENAS com um objeto JSON válido (sem markdown, sem comentários, sem cercas \`\`\`), seguindo exatamente esta estrutura:
{
  "documentType": "",
  "beneficiary": { "name": "", "birth": "", "sex": "", "sus": "" },
  "mother": { "name": "", "birth": "", "cpf": "", "rg": "", "rgIssuer": "", "phone": "", "email": "" },
  "father": { "name": "", "birth": "", "cpf": "", "phone": "" },
  "guardian": { "name": "", "birth": "", "cpf": "", "rg": "", "rgIssuer": "", "phone": "", "relationship": "" },
  "address": { "street": "", "addressNumber": "", "neighborhood": "", "city": "", "state": "", "zip": "" },
  "extras": { "schoolName": "", "grade": "", "weight": "", "height": "", "governmentBenefitName": "", "governmentBenefitAmount": "", "householdNetIncome": "", "housingPayment": "" },
  "otherPeople": [],
  "rawText": ""
}

Regras obrigatórias:
1. NUNCA invente ou chute dados ilegíveis; deixe "" quando não estiver claramente visível.
2. Converta TODAS as datas para o formato ISO "YYYY-MM-DD", inclusive datas escritas por extenso em Certidão de Nascimento (ex.: "aos dezesseis dias do mês de julho de dois mil e vinte" -> "2020-07-16").
3. Formate CPF como "000.000.000-00", CEP como "00000-000", Cartão SUS apenas 15 dígitos (ex.: "700001234567890"), Gênero como "Masculino" ou "Feminino".
4. Em "rgIssuer", coloque órgão expedidor/UF (ex.: "SSP/AL", "PC/AL", "SDS/PE", "DETRAN/AL").
5. Em "address.state", use o nome do estado por extenso (ex.: "Alagoas", "Pernambuco", "Bahia").
6. Em "address.street", coloque o logradouro (ex.: "Rua São José" ou "Sítio Curralinho") e, se houver bairro separado, coloque também em "neighborhood".
7. Preserve acentuação correta em português nos nomes e endereços.`;

function extractJsonObject(raw: string): Record<string, any> | null {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function callGatewayVision(
  token: string,
  model: string,
  slot: DocSlot,
  imageDataUrl: string,
  fileName: string
) {
  const res = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      max_tokens: 1400,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: `${SLOT_INSTRUCTIONS[slot]}\nArquivo enviado: ${fileName || 'documento'}.\nLeia cuidadosamente a imagem mesmo que esteja girada, com sombra ou foto de celular, e retorne o JSON preenchido.`,
            },
            {
              type: 'image_url',
              image_url: { url: imageDataUrl },
            },
          ],
        },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    return { ok: false as const, status: res.status, error: errText.slice(0, 300) };
  }

  const body = await res.json();
  const content = body?.choices?.[0]?.message?.content;
  const text = typeof content === 'string' ? content : Array.isArray(content) ? content.map((c: any) => c?.text || '').join('') : '';
  const parsed = extractJsonObject(text);
  if (!parsed) {
    return { ok: false as const, status: 502, error: 'invalid_json' };
  }
  return { ok: true as const, data: parsed, model };
}

async function callDirectGeminiVision(
  apiKey: string,
  slot: DocSlot,
  imageDataUrl: string,
  fileName: string
) {
  const m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(imageDataUrl);
  if (!m) return { ok: false as const, status: 400, error: 'bad_data_url' };
  const [, mimeType, base64Data] = m;
  const model = 'gemini-2.5-flash';
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        generationConfig: { temperature: 0, responseMimeType: 'application/json' },
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `${SLOT_INSTRUCTIONS[slot]}\nArquivo enviado: ${fileName || 'documento'}.\nLeia cuidadosamente a imagem mesmo que esteja girada, com sombra ou foto de celular, e retorne o JSON preenchido.`,
              },
              { inlineData: { mimeType, data: base64Data } },
            ],
          },
        ],
      }),
    }
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    return { ok: false as const, status: res.status, error: errText.slice(0, 300) };
  }
  const body = await res.json();
  const text = (body?.candidates?.[0]?.content?.parts || []).map((p: any) => p?.text || '').join('');
  const parsed = extractJsonObject(text);
  if (!parsed) return { ok: false as const, status: 502, error: 'invalid_json' };
  return { ok: true as const, data: parsed, model: `google/${model}` };
}

export async function POST(req: Request) {
  const session = readSessionFromRequest(req);
  if (!session?.userId) {
    return Response.json({ ok: false, error: 'Autenticação necessária.' }, { status: 401 });
  }

  let body: any = null;
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false, error: 'Requisição inválida.' }, { status: 400 });
  }

  const slot = (['beneficiary', 'mother_guardian', 'residence', 'father', 'household', 'generic'].includes(body?.slot)
    ? body.slot
    : 'generic') as DocSlot;
  const imageDataUrl = String(body?.imageDataUrl || '');
  const fileName = String(body?.fileName || 'documento').slice(0, 120);

  if (!imageDataUrl.startsWith('data:image/') || imageDataUrl.length > 8_500_000) {
    return Response.json({ ok: false, error: 'Imagem inválida ou muito grande.' }, { status: 400 });
  }

  const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || '';
  if (geminiKey) {
    try {
      const direct = await callDirectGeminiVision(geminiKey, slot, imageDataUrl, fileName);
      if (direct.ok) {
        return Response.json({
          ok: true,
          engine: 'ai-vision',
          model: direct.model,
          data: direct.data,
        });
      }
    } catch {
      // Fall through to Vercel AI Gateway
    }
  }

  const token =
    process.env.AI_GATEWAY_API_KEY ||
    req.headers.get('x-vercel-oidc-token') ||
    process.env.VERCEL_OIDC_TOKEN ||
    '';
  if (!token) {
    return Response.json({ ok: false, fallback: true, reason: 'no_gateway_token' }, { status: 200 });
  }

  const models = ['google/gemini-2.5-flash', 'openai/gpt-4o-mini'];
  let lastReason = 'gateway_error';

  for (const model of models) {
    try {
      const result = await callGatewayVision(token, model, slot, imageDataUrl, fileName);
      if (result.ok) {
        return Response.json({
          ok: true,
          engine: 'ai-vision',
          model: result.model,
          data: result.data,
        });
      }
      lastReason = `${model}:${result.status}`;
    } catch (e: any) {
      lastReason = `${model}:${e?.message || 'network_error'}`;
    }
  }

  return Response.json({ ok: false, fallback: true, reason: lastReason }, { status: 200 });
}
