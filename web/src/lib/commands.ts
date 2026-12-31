export type Command =
  | { kind: "describe" | "repeat" | "stop" | "save" | "teach" | "help" }
  | { kind: "open"; screen: "describe" | "people" | "memories" | "settings" }
  | { kind: "ask"; question: string };

/**
 * Commands must match the whole phrase. Matching a word anywhere would turn a question like
 * "did someone take the cake?" into a command.
 */
const RULES: [RegExp, Command][] = [
  [/^(stop|quiet|be quiet|cancel|enough|bye|goodbye|exit|thank you|thanks|that's all|thats all)$/, { kind: "stop" }],
  [/^(repeat|repeat that|say (that|it) again|again|once more)$/, { kind: "repeat" }],
  [/^(save|keep|remember) (this|that|it|this moment|the moment)$|^save$/, { kind: "save" }],
  [/^(remember|learn|teach|add|upload)( you)?( a| this| the| new| a new| someone)* ?(person|face|someone)( new)?$/, { kind: "teach" }],
  [/^(describe|shoot|film|record|look)( this| it| that| again| around| now| a video| the scene| the room)*$/, { kind: "describe" }],
  [/^take a (look|video)$/, { kind: "describe" }],
  [/^(what's|what is) (happening|going on|around me|in front of me)( now| here| around me)?$/, { kind: "describe" }],
  [/^(help|what can (you|i) (do|say))$/, { kind: "help" }],
  [/^(open|go to|show)( me)?( my| the)? people$/, { kind: "open", screen: "people" }],
  [/^(open|go to|show)( me)?( my| the)? (memories|saved moments)$/, { kind: "open", screen: "memories" }],
  [/^(open|go to|show)( me)?( my| the)? settings$/, { kind: "open", screen: "settings" }],
  [/^(open|go to|show)( me)?( my| the)? (camera|home)$/, { kind: "open", screen: "describe" }],
];

export function parseCommand(heard: string): Command | null {
  const question = heard.trim();
  const phrase = question
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/[.,!?]/g, "")
    .replace(/^(hey |ok |okay )?netra\s+/, "")
    .replace(/^please\s+|\s+please$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!phrase) return null;
  return RULES.find(([rule]) => rule.test(phrase))?.[1] ?? { kind: "ask", question };
}
