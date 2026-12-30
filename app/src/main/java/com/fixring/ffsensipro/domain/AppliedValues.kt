package com.fixring.ffsensipro.domain

/**
 * Tiny codec for "the value the user last applied" per control.
 *
 * Stored as `controlId=value` lines in DataStore. Values are always numbers or `WxH`, so a
 * simple split is safe and keeps the payload readable in a bug report.
 */
object AppliedValueCodec {

    fun encode(values: Map<String, String>): String =
        values.entries
            .filter { (id, value) -> id.isNotBlank() && value.isNotBlank() }
            .sortedBy { it.key }
            .joinToString("\n") { (id, value) -> "$id=$value" }

    fun decode(raw: String?): Map<String, String> {
        if (raw.isNullOrBlank()) return emptyMap()
        return raw.lineSequence()
            .mapNotNull { line ->
                val separator = line.indexOf('=')
                if (separator <= 0 || separator == line.lastIndex) return@mapNotNull null
                val id = line.substring(0, separator).trim()
                val value = line.substring(separator + 1).trim()
                if (id.isEmpty() || value.isEmpty()) null else id to value
            }
            .toMap()
    }
}
