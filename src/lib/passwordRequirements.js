export const PASSWORD_REQUIREMENTS = [
  {
    id: "length",
    label: "At least 8 characters",
    test: (password) => password.length >= 8,
  },
  {
    id: "lowercase",
    label: "A lowercase letter",
    test: (password) => /[a-z]/.test(password),
  },
  {
    id: "uppercase",
    label: "An uppercase letter",
    test: (password) => /[A-Z]/.test(password),
  },
  {
    id: "number",
    label: "A number",
    test: (password) => /\d/.test(password),
  },
  {
    id: "symbol",
    label: "A symbol (for example, ! or #)",
    test: (password) => /[^A-Za-z0-9]/.test(password),
  },
];

export function getPasswordRequirementStatus(password) {
  return PASSWORD_REQUIREMENTS.map((requirement) => ({
    ...requirement,
    met: requirement.test(password),
  }));
}

export function isPasswordValid(password) {
  return PASSWORD_REQUIREMENTS.every((requirement) => requirement.test(password));
}
