package com.shadecode.student

import org.json.JSONArray
import org.json.JSONObject

internal data class NativeSpeechPronunciationSubmission(
    val writtenForm: String,
    val engineForm: String,
    val language: ShadecodeSpeechLanguage,
    val regionTags: Set<String> = emptySet(),
    val register: ShadecodeSpeechRegister = ShadecodeSpeechRegister.UNKNOWN,
    val sourceReference: String,
    val rightsBasis: ShadecodeSpeechConsentBasis,
    val rightsAttested: Boolean,
)

internal object NativeSpeechPronunciationApiPayload {
    private val wordPattern = Regex("[\\p{L}\\p{M}\\p{N}]+")
    private val sourceReferencePattern = Regex("[a-z0-9][a-z0-9._:/-]{2,239}", RegexOption.IGNORE_CASE)
    private val uuidPattern = Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", RegexOption.IGNORE_CASE)

    fun submission(
        value: NativeSpeechPronunciationSubmission,
        existingContributionId: String? = null,
    ): JSONObject {
        require(value.writtenForm.length <= 160 && wordPattern.matches(value.writtenForm)) {
            "Enter exactly one written word."
        }
        require(value.engineForm.isNotBlank() && value.engineForm.length <= 160)
        require(value.language != ShadecodeSpeechLanguage.UNKNOWN)
        require(value.regionTags.size <= 12 && value.regionTags.all {
            it.isNotBlank() && it.length <= 48
        })
        require(value.regionTags.map { it.lowercase(java.util.Locale.ROOT) }.distinct().size == value.regionTags.size)
        require(value.sourceReference.length <= 240 && sourceReferencePattern.matches(value.sourceReference))
        require(value.rightsBasis != ShadecodeSpeechConsentBasis.UNKNOWN && value.rightsAttested) {
            "Confirm that you have the right to submit this text."
        }
        if (existingContributionId != null) require(uuidPattern.matches(existingContributionId))

        return JSONObject()
            .put("action", "submit")
            .put("writtenForm", value.writtenForm)
            .put("engineForm", value.engineForm)
            .put("language", value.language.name)
            .put("regionTags", JSONArray(value.regionTags.toList()))
            .put("register", value.register.name)
            .put("sourceReference", value.sourceReference)
            .put("rightsBasis", value.rightsBasis.name)
            .put("rightsAttested", true)
            .apply {
                if (existingContributionId != null) put("contributionId", existingContributionId)
            }
    }

    fun review(
        contributionId: String,
        decision: ShadecodeSpeechReviewDecision,
        rightsDecision: ShadecodeSpeechRightsReview,
        noteCode: String,
    ): JSONObject {
        require(uuidPattern.matches(contributionId))
        require(noteCode.matches(Regex("[a-z0-9_-]{3,48}", RegexOption.IGNORE_CASE)))
        require(decision != ShadecodeSpeechReviewDecision.APPROVE ||
            rightsDecision == ShadecodeSpeechRightsReview.CLEARED) {
            "Approval requires explicit source-rights clearance."
        }
        return JSONObject()
            .put("action", "review")
            .put("contributionId", contributionId)
            .put("decision", decision.name)
            .put("rightsDecision", rightsDecision.name)
            .put("noteCode", noteCode)
    }
}
