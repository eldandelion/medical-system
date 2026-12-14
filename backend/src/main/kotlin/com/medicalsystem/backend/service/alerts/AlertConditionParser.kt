package com.medicalsystem.backend.service.alerts

/**
 * 告警条件表达式解析器（递归下降，无任何脚本/反射能力）。
 *
 * 语法见 [AlertCondition] 文档。AND 优先级高于 OR；支持括号。
 */
object AlertConditionParser {

    private const val MAX_DEPTH = 64

    private val TOKEN_RE = Regex(
        """\s*(>=|<=|==|!=|>|<|\(|\)|"([^"]*)"|'([^']*)'|[A-Za-z_][A-Za-z0-9_*]*|-?\d+(?:\.\d+)?)"""
    )
    private val FIELD_RE = Regex("""[A-Za-z_][A-Za-z0-9_]*\*?""")
    private val KEYWORDS = setOf("AND", "OR", "IS_YES")
    private val RESERVED_UNQUOTED_LITERALS = KEYWORDS + setOf("(", ")", "==", "!=", ">=", "<=", ">", "<")

    fun parse(expression: String): AlertCondition {
        val tokens = tokenize(expression)
        if (tokens.isEmpty()) throw AlertRuleParseException("条件表达式为空")
        val parser = Parser(tokens)
        val cond = parser.parseOr()
        if (!parser.atEnd()) throw AlertRuleParseException("条件表达式存在无法解析的多余内容: '${parser.remaining()}' (表达式: $expression)")
        return cond
    }

    private fun tokenize(expression: String): List<String> {
        val tokens = mutableListOf<String>()
        var idx = 0
        while (idx < expression.length) {
            val match = TOKEN_RE.matchAt(expression, idx) ?: run {
                if (expression.substring(idx).isBlank()) break
                val rest = expression.substring(idx).trim()
                throw AlertRuleParseException("条件表达式含非法字符: '$rest' (表达式: $expression)")
            }
            tokens.add(match.groupValues[1])
            idx = match.range.last + 1
        }
        return tokens
    }

    private class Parser(private val tokens: List<String>) {
        private var pos = 0

        fun atEnd(): Boolean = pos >= tokens.size
        fun remaining(): String = tokens.drop(pos).joinToString(" ")
        private fun peek(): String? = tokens.getOrNull(pos)
        private fun next(): String {
            if (atEnd()) throw AlertRuleParseException("条件表达式意外结束")
            return tokens[pos++]
        }
        private fun expect(token: String) {
            val t = next()
            if (!t.equals(token, ignoreCase = true)) {
                throw AlertRuleParseException("期望 '$token' 但遇到 '$t'")
            }
        }

        fun parseOr(depth: Int = 0): AlertCondition {
            val parts = mutableListOf(parseAnd(depth))
            while (peek()?.equals("OR", ignoreCase = true) == true) {
                next()
                parts.add(parseAnd(depth))
            }
            return if (parts.size == 1) parts[0] else AlertCondition.Or(parts)
        }

        fun parseAnd(depth: Int = 0): AlertCondition {
            val parts = mutableListOf(parseAtom(depth))
            while (peek()?.equals("AND", ignoreCase = true) == true) {
                next()
                parts.add(parseAtom(depth))
            }
            return if (parts.size == 1) parts[0] else AlertCondition.And(parts)
        }

        private fun parseAtom(depth: Int = 0): AlertCondition {
            if (peek() == "(") {
                if (depth >= MAX_DEPTH) {
                    throw AlertRuleParseException("条件表达式括号嵌套深度超过上限 ($MAX_DEPTH)")
                }
                next()
                val inner = parseOr(depth + 1)
                expect(")")
                return inner
            }
            return parseComparison()
        }

        private fun parseComparison(): AlertCondition {
            val field = next()
            if (!FIELD_RE.matches(field) || field.uppercase() in KEYWORDS) {
                throw AlertRuleParseException("非法字段名: '$field'")
            }
            val opToken = peek() ?: throw AlertRuleParseException("字段 '$field' 后缺少比较符")
            if (opToken.equals("IS_YES", ignoreCase = true)) {
                next()
                return AlertCondition.IsYes(field)
            }
            val op = when (opToken) {
                ">=" -> Op.GE; "<=" -> Op.LE; ">" -> Op.GT; "<" -> Op.LT; "==" -> Op.EQ; "!=" -> Op.NE
                else -> throw AlertRuleParseException("非法比较符 '$opToken'（支持 >= <= > < == != IS_YES）")
            }
            next()
            val litToken = next()
            return AlertCondition.Comparison(field, op, parseLiteral(litToken))
        }

        private fun parseLiteral(litToken: String): Literal {
            if (litToken.uppercase() in RESERVED_UNQUOTED_LITERALS) {
                throw AlertRuleParseException("非法字面量: '$litToken'")
            }
            val isDoubleQuoted = litToken.length >= 2 && litToken.startsWith('"') && litToken.endsWith('"')
            val isSingleQuoted = litToken.length >= 2 && litToken.startsWith('\'') && litToken.endsWith('\'')
            if (isDoubleQuoted || isSingleQuoted) {
                return Literal.Str(litToken.substring(1, litToken.length - 1))
            }
            return litToken.toDoubleOrNull()?.takeIf { it.isFinite() }?.let { Literal.Num(it) } ?: Literal.Str(litToken)
        }
    }
}
