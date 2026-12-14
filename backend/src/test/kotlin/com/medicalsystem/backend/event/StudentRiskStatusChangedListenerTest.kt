package com.medicalsystem.backend.event

import com.medicalsystem.backend.model.RiskStatus
import com.medicalsystem.backend.repository.ReferralRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import com.medicalsystem.backend.service.NotificationService
import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Test
import org.mockito.kotlin.any
import org.mockito.kotlin.doThrow
import org.mockito.kotlin.mock
import org.mockito.kotlin.verifyNoInteractions
import org.mockito.kotlin.whenever
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.SimpleTransactionStatus

class StudentRiskStatusChangedListenerTest {

    private val referralRepository = mock<ReferralRepository>()
    private val studentJpaRepository = mock<StudentJpaRepository>()
    private val userJpaRepository = mock<UserJpaRepository>()
    private val notificationService = mock<NotificationService>()
    private val transactionManager = mock<PlatformTransactionManager>()

    private val listener = StudentRiskStatusChangedListener(
        referralRepository = referralRepository,
        studentJpaRepository = studentJpaRepository,
        userJpaRepository = userJpaRepository,
        notificationService = notificationService,
        transactionManager = transactionManager
    )

    @Test
    fun `notifyHighRisk swallows readOnlyTransaction failure without throwing`() {
        whenever(transactionManager.getTransaction(any())).thenReturn(SimpleTransactionStatus())
        doThrow(RuntimeException("db read timeout")).whenever(studentJpaRepository).findById(42L)

        assertDoesNotThrow {
            listener.onStudentRiskStatusChanged(
                StudentRiskStatusChangedEvent(
                    studentId = 42L,
                    oldStatus = RiskStatus.LOW,
                    newStatus = RiskStatus.HIGH,
                    notificationsAlreadySent = false
                )
            )
        }
        verifyNoInteractions(notificationService)
    }

    @Test
    fun `notifyMediumRisk swallows readOnlyTransaction failure without throwing`() {
        whenever(transactionManager.getTransaction(any())).thenReturn(SimpleTransactionStatus())
        doThrow(RuntimeException("db read timeout")).whenever(studentJpaRepository).findById(43L)

        assertDoesNotThrow {
            listener.onStudentRiskStatusChanged(
                StudentRiskStatusChangedEvent(
                    studentId = 43L,
                    oldStatus = RiskStatus.LOW,
                    newStatus = RiskStatus.MEDIUM,
                    notificationsAlreadySent = false
                )
            )
        }
        verifyNoInteractions(notificationService)
    }
}
