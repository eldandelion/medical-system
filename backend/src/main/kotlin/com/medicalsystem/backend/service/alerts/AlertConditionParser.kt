package com.medicalsystem.backend.service.alerts

import com.medicalsystem.backend.model.RiskFlagName
import com.medicalsystem.backend.model.RiskStatus

/**
 * 告警条件表达式解析器（递归下降，无任何脚本/反射能力）。
 *
 * 语法见 [AlertCondition] 文档。AND 优先级高于 OR；支持括号。
 */
object AlertConditionParser {

    private val TOKEN_RE = Regex(
        """\s*(>=|<=|==|!=|>|<|\(|\)|"([^"]*)"|'([^']*)'|[A-Za-z_][A-Za-z0-9_*]*|-?\d+(?:\.\d+)?)"""
    )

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
                val rest = expression.drop(idx).trim()
                if (rest.isEmpty()) break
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
        private fun next(): String = tokens[pos++]
        private fun expect(token: String) {
            val t = next()
            if (!t.equals(token, ignoreCase = true)) {
                throw AlertRuleParseException("期望 '$token' 但遇到 '$t'")
            }
        }

        fun parseOr(): AlertCondition {
            val parts = mutableListOf(parseAnd())
            while (peek()?.equals("OR", ignoreCase = true) == true) {
                next()
                parts.add(parseAnd())
            }
            return if (parts.size == 1) parts[0] else AlertCondition.Or(parts)
        }

        fun parseAnd(): AlertCondition {
            val parts = mutableListOf(parseAtom())
            while (peek()?.equals("AND", ignoreCase = true) == true) {
                next()
                parts.add(parseAtom())
            }
            return if (parts.size == 1) parts[0] else AlertCondition.And(parts)
        }

        private fun parseAtom(): AlertCondition {
            if (peek() == "(") {
                next()
                val inner = parseOr()
                expect(")")
                return inner
            }
            return parseComparison()
        }

        private fun parseComparison(): AlertCondition {
            val field = next()
            if (!Regex("[A-Za-z_][A-Za-z0-9_*]*").matches(field)) {
                throw AlertRuleParseException("非法字段名: '$field'")
            }
            val opToken = peek() ?: throw AlertRuleParseException("字段 '$field' 后缺少比较符")
            if (opToken.equals("IS_YES", ignoreCase = true)) {
                next()
                return AlertCondition.Comparison(field, Op.EQ, Literal.Str(IS_YES_MARKER))
            }
            val op = when (opToken) {
                ">=" -> Op.GE; "<=" -> Op.LE; ">" -> Op.GT; "<" -> Op.LT; "==" -> Op.EQ; "!=" -> Op.NE
                else -> throw AlertRuleParseException("非法比较符 '$opToken'（支持 >= <= > < == != IS_YES）")
            }
            next()
            val litToken = next()
            val literal = litToken.toDoubleOrNull()?.let { Literal.Num(it) }
                ?: if (litToken.startsWith("\"") || litToken.startsWith("'")) Literal.Str(litToken.trim('\'', '"'))
                else Literal.Str(litToken)
            return AlertCondition.Comparison(field, op, literal)
        }
    }

    /** IS_YES 内部标记：由 [AlertEvaluationContext] 按甲方"是"编码语义解释。 */
    const val IS_YES_MARKER = "__is_yes__"
}
