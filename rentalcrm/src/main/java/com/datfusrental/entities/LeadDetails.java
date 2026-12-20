package com.datfusrental.entities;

import java.util.Date;

import javax.persistence.Column;
import javax.persistence.Entity;
import javax.persistence.GeneratedValue;
import javax.persistence.GenerationType;
import javax.persistence.Id;
import javax.persistence.Lob;
import javax.persistence.Table;
import javax.persistence.Temporal;
import javax.persistence.TemporalType;

import lombok.Data;

@Entity
@Table(name = "lead_details")
@Data
public class LeadDetails {
		
	@Id
	@GeneratedValue(strategy= GenerationType.IDENTITY)
	@Column(name = "id")
	private Long id;

    // Null for existing bookings. Upgrade rows contain financial differences only.
    @Column(name = "upgrade_root_id")
    private Long upgradeRootId;
    @Column(name = "upgrade_previous_id", unique = true)
    private Long upgradePreviousId;
    @Column(name = "upgrade_request_id", unique = true, length = 36)
    private String upgradeRequestId;
    @Column(name = "upgrade_old_total")
    private Long upgradeOldTotal;
    @Column(name = "upgrade_new_total")
    private Long upgradeNewTotal;
    @Column(name = "upgrade_received_margin")
    private Long upgradeReceivedMargin;
    @Lob
    @Column(name = "upgrade_snapshot")
    @com.fasterxml.jackson.annotation.JsonIgnore
    private String upgradeSnapshot;
    
    @Column(name = "is_split")
	private Boolean isSplit;

	@Column(name = "booking_id")
	private String bookingId;
	
	@Column(name = "company_name")
	private String companyName;
	
	@Column(name = "category_type_name")
	private String categoryTypeName;
	
	@Column(name = "super_category")
	private String superCategory;
	
	@Column(name = "category")
	private String category;
	
	@Column(name = "sub_category")
	private String subCategory;

	@Temporal(TemporalType.TIMESTAMP)
	@Column(name = "pickup_date_time")
	private Date pickupDateTime;
	
	@Column(name = "pickup_hub")
	private String pickupHub;
	
	@Column(name = "pickup_point")
	private String pickupPoint;
	
	@Temporal(TemporalType.TIMESTAMP)
	@Column(name = "drop_date_time")
	private Date dropDateTime;
	
	@Column(name = "drop_hub")
	private String dropHub;
	
	@Column(name ="drop_point")
	private String dropPoint;
	
	@Column(name = "activity_location")
	private String activityLocation;
	
	@Column(name = "custome_name")
	private String customeName;
	
	@Column(name = "country_dial_code")
	private String countryDialCode;
	
	@Column(name = "customer_mobile")
	private String customerMobile;
	
	@Column(name = "alternate_mobile")
	private String alternateMobile;
	
	@Column(name = "customer_email_id")
	private String customerEmailId;
	
	@Column(name = "total_days")
	private int totalDays;
	
	@Column(name = "quantity")
	private int quantity;
	
	@Column(name = "kid_quantity")
	private int kidQuantity;
	
	@Column(name = "infant_quantity")
	private int infantQuantity;
	
	@Column(name = "vendor_rate")
	private long vendorRate;
	
	@Column(name = "vendor_rate_for_kids")
	private long vendorRateForKids;
	
	@Column(name = "pay_to_vendor")
	private long payToVendor;
	
	@Column(name = "company_rate")
	private long companyRate;
	
	@Column(name = "company_rate_for_kids")
	private long companyRateForKids;
	
	@Column(name = "pay_to_company")
	private long payToCompany;
	
	@Column(name = "booking_amount")
	private long bookingAmount;
	
	@Column(name = "balance_amount")
	private long balanceAmount;
	
	@Column(name = "total_amount")
	private long totalAmount;
	
	@Column(name = "security_amount")
	private long securityAmount;
	
	@Column(name = "delivery_amount_to_company")
	private long deliveryAmountToCompany;
	
	@Column(name = "delivery_amount_to_vendor")
	private long deliveryAmountToVendor;
	
	@Column(name = "actual_amount")
	private long actualAmount;
	
	@Column(name = "discount_type")
	private String discountType;
	
	@Column(name = "discount")
	private long discount;
	
	@Column(name = "payment_type")
	private String paymentType;
	
	@Column(name = "vendor_id")
	private Long vendorId;
	
	@Column(name = "vendor_name")
	private String vendorName;
	
	@Lob
	@Column(name = "remarks")
	private String remarks;
	
	@Column(name = "pseudo_name")
	private String pseudoName;
	
	@Column(name = "created_by")
	private String createdBy;
	
	@Column(name = "created_by_name")
	private String createdByName;
	
	@Column(name = "updated_by")
	private String updatedBy;
	
	@Column(name = "teamleader_id")
	private String teamleaderId;
	
	@Column(name = "admin_id")
	private String adminId;
	
	@Column(name = "superadmin_id")
	private String superadminId;
	
	@Column(name = "status")
	private String status;
	
	@Column(name = "second_status")
	private String secondStatus;
	
	@Column(name = "lead_origine")
	private String leadOrigine;
	
	@Column(name = "lead_type")
	private String leadType;
	
	@Column(name = "self_pd_type")
	private String selfPdType;
	
	@Column(name = "next_followup_date")
	private Date nextFollowupDate;
	
	@Column(name = "customer_company_name")
	private String customerCompanyName;
	
	@Column(name = "customer_company_address")
	private String customerCompanyAddress;
	
	@Column(name = "customer_company_gst")
	private String customerCompanyGST;
	
	@Column(name = "need_gst_invoice")
	private Boolean needGstInvoice;
	
	@Column(name = "gst_amount")
	private long gstAmount;
	
	@Column(name = "booking_amount_with_gst")
	private Long bookingAmountWithGst;
	
	@Column(name = "balance_amount_with_gst")
	private Long balanceAmountWithGst;
	
	@Lob
	@Column(name = "notes")
	private String notes;
	
	@Column(name = "pickup_confirmed")
	private String pickupConfirmed;
	
	@Column(name = "drop_confirmed")
	private String dropConfirmed;
	
	@Lob
	@Column(name = "pick_drop_confirmed_notes")
	private String pickDropConfirmedNotes;
	
	@Column(name = "created_at")
	private Date createdAt;
	
	@Column(name = "updated_At")
	private Date updatedAt;
	
	@Temporal(TemporalType.TIMESTAMP)
	@Column(name = "change_status_date")
	private Date changeStatusDate;
	
	@Column(name = "vendor_code")
	private String vendorCode;
}
