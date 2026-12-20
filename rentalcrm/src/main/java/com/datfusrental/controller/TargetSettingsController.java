package com.datfusrental.controller;

import org.springframework.web.bind.annotation.*;
import com.datfusrental.exceptions.BizException;
import com.datfusrental.object.request.Request;
import com.datfusrental.object.request.TargetSettings;
import com.datfusrental.object.request.TargetSettings.Change;
import com.datfusrental.object.response.GenricResponse;
import com.datfusrental.object.response.Response;
import com.datfusrental.services.TargetSettingsService;

@CrossOrigin(origins = "*")
@RestController
public class TargetSettingsController {
    private final TargetSettingsService service;

    public TargetSettingsController(TargetSettingsService service) {
        this.service = service;
    }

    private Response<TargetSettings> ok(TargetSettings data) {
        return new GenricResponse<TargetSettings>().createSuccessResponse(data, 200);
    }

    private Change input(Request<Change> request) throws BizException {
        if (request.getPayload() == null) throw new BizException(400, "Missing settings.");
        return request.getPayload();
    }

    @PostMapping("getTargetConfig")
    public Response<TargetSettings> get() throws BizException {
        return ok(service.settings());
    }

    @PostMapping("saveTargetConfig")
    public Response<TargetSettings> save(@RequestBody Request<Change> request) throws Exception {
        return ok(service.saveConfig(input(request)));
    }

    @PostMapping("saveAgentTarget")
    public Response<TargetSettings> saveAgent(@RequestBody Request<Change> request) throws BizException {
        return ok(service.changeOverride(input(request), false));
    }

    @PostMapping("deleteAgentTarget")
    public Response<TargetSettings> deleteAgent(@RequestBody Request<Change> request) throws BizException {
        return ok(service.changeOverride(input(request), true));
    }

    @ExceptionHandler(BizException.class)
    public org.springframework.http.ResponseEntity<Response<TargetSettings>> error(BizException e) {
        int code = e.getErrorCode() == 403 ? 403 : 400;
        return org.springframework.http.ResponseEntity.status(code)
            .body(new GenricResponse<TargetSettings>().createErrorResponse(code, e.getMessage()));
    }
}
